// ES-416 · Se carga con NODE_OPTIONS=--require en los pasos de prueba: cualquier conexión TCP/TLS de un proceso Node que no sea a la propia
// máquina falla y queda anotada. Evita que una prueba llegue a staging, al piloto, al correo o a un proveedor de IA.
// Límite: no cubre procesos que no son Node (Chromium, Postgres) ni UDP/DNS.
const net = require('node:net');
const fs = require('node:fs');

const isLoopback = (host) => !host || host === 'localhost' || host === '::1' || host === '[::1]' || host === '::ffff:127.0.0.1'
  || /^127(\.\d{1,3}){3}$/.test(host) || /\.localhost$/i.test(host) || host === '0.0.0.0' || host === '::';

function targetOf(args) {
  let [first, second] = args;
  if (Array.isArray(first)) [first, second] = first; // forma interna de net.connect: [opciones, callback]
  if (first && typeof first === 'object') return first.path ? null : { host: first.host, port: first.port };
  if (typeof first === 'string' && !/^\d+$/.test(first)) return null; // ruta de socket local
  return { host: typeof second === 'string' ? second : undefined, port: first };
}

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function guardedConnect(...args) {
  const target = targetOf(args);
  if (target && !isLoopback(target.host)) {
    const error = Object.assign(new Error(`ci-local: conexión de red bloqueada hacia ${target.host}:${target.port}`), { code: 'ENETUNREACH' });
    try { if (process.env.CI_LOCAL_NET_LOG) fs.appendFileSync(process.env.CI_LOCAL_NET_LOG, `${target.host}:${target.port}\n`); } catch { /* el bloqueo vale aunque no se pueda anotar */ }
    process.nextTick(() => this.destroy(error));
    return this;
  }
  return connect.apply(this, args);
};

module.exports = { isLoopback, targetOf };
