import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

import type { Request } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

import { entorno } from "../config/entorno";

function claveValida(recibida: string | undefined) {
  const esperada = entorno.PROXY_CLAVE;
  if (!esperada || !recibida) return false;
  const a = Buffer.from(recibida);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Las peticiones del panel salen del servidor de Next, no del navegador. Sin
 * esto todas compartirían la IP del servidor y un solo contador. Solo se acepta
 * la IP reenviada si viene con PROXY_CLAVE, para que nadie pueda falsearla.
 */
function claveCliente(req: Request) {
  const reenviada = req.get("x-alikai-cliente-ip");
  if (reenviada && isIP(reenviada) && claveValida(req.get("x-alikai-proxy-clave"))) {
    return ipKeyGenerator(reenviada);
  }
  return ipKeyGenerator(req.ip ?? "");
}

function respuestaExcedida(mensaje: string) {
  return {
    ok: false,
    error: { codigo: "DEMASIADAS_PETICIONES", mensaje },
  };
}

/**
 * Límite general de la API. En desarrollo se deja holgado para no estorbar
 * durante las pruebas.
 */
export const limiteGeneral = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: entorno.esProduccion ? 300 : 5000,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: claveCliente,
  message: respuestaExcedida(
    "Has hecho demasiadas peticiones. Espera unos minutos.",
  ),
});

/**
 * Crea un límite independiente para un formulario público.
 *
 * Cada formulario lleva su propio contador: enviar un mensaje de contacto no
 * debe agotar la cuota de quien además quiere postular como voluntario o
 * registrar una donación.
 */
export function crearLimiteFormulario() {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: entorno.esProduccion ? 5 : 500,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: claveCliente,
    message: respuestaExcedida(
      "Recibimos varios envíos desde tu conexión. Intenta nuevamente más tarde o escríbenos por correo.",
    ),
  });
}

/** Límite para el inicio de sesión, contra intentos de fuerza bruta. */
export const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: entorno.esProduccion ? 10 : 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: claveCliente,
  skipSuccessfulRequests: true,
  message: respuestaExcedida(
    "Demasiados intentos de inicio de sesión. Espera 15 minutos.",
  ),
});
