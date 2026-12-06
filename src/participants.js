// Nombre con el que se registra quien entra por el enlace general de una ronda.

const ANONYMOUS_NAME = 'Participante anónimo';

function cleanName(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

// Devuelve { name, anonymous } o { error } si falta el nombre y no se eligió el anonimato.
function joinIdentity(body) {
  const b = body || {};
  if (b.anonymous === true || b.anonymous === 'true') return { name: ANONYMOUS_NAME, anonymous: true };
  const name = cleanName(b.name);
  if (!name) return { error: 'Escribe tu nombre o elige participar de forma anónima' };
  return { name, anonymous: false };
}

module.exports = { ANONYMOUS_NAME, cleanName, joinIdentity };
