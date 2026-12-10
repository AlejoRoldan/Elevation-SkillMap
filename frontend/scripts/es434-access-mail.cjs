// ES-434: compilación v7, API real, PostgreSQL desechable y buzón SMTP de prueba.
// Desde frontend: ES434_TEST_DATABASE_URL=<PostgreSQL local desechable>
// PLAYWRIGHT_MODULE=<playwright> node scripts/es434-access-mail.cjs
// Las cuentas y los mensajes se generan en loopback. El buzón no reenvía correo.
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const frontend = path.resolve(__dirname, '..');
const backend = createRequire(path.resolve(frontend, '../backend/package.json'));
const random = () => randomBytes(9).toString('hex');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const close = server => new Promise(resolve => server.close(resolve));

async function testMailbox(cleanup) {
  const { SMTPServer } = backend('smtp-server');
  const messages = [];
  const smtp = new SMTPServer({
    authOptional: true, disabledCommands: ['AUTH', 'STARTTLS'], logger: false, disableReverseLookup: true,
    onRcptTo(recipient, _session, done) {
      done(/^es434-[0-9a-f]+@example\.test$/.test(recipient.address) ? null : new Error('Solo destinatarios sintéticos de ES-434'));
    },
    onData(stream, session, done) {
      const chunks = [];
      stream.on('data', chunk => chunks.push(chunk));
      stream.on('end', () => {
        messages.push({ recipients: session.envelope.rcptTo.map(entry => entry.address), raw: Buffer.concat(chunks).toString('utf8') });
        done();
      });
    },
  });
  const port = await new Promise((resolve, reject) => {
    smtp.once('error', reject);
    smtp.listen(0, '127.0.0.1', () => resolve(smtp.server.address().port));
  });
  cleanup.push(async () => { backend('./utils/mailSmtp').closeSmtp(); await close(smtp); });
  Object.assign(process.env, {
    MAIL_PROVIDER: 'smtp', MAIL_FROM: 'Elevation <no-reply@example.test>',
    SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port), SMTP_SECURE: 'false', SMTP_USER: '', SMTP_PASS: '',
  });
  return messages;
}

function mailLink(mail, recipient, origin, pathname, expectedBody) {
  assert.ok(mail, 'El buzón SMTP de prueba debe recibir el mensaje');
  assert.equal(mail.recipients.length, 1, 'Cada mensaje tiene un único destinatario');
  assert.ok(mail.recipients[0] === recipient, 'El mensaje llega a la cuenta sintética esperada');
  const text = mail.raw.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  assert.ok(text.includes(expectedBody), 'El correo tiene el texto del idioma esperado');
  const link = text.match(/http:\/\/127\.0\.0\.1:\d+\/[a-z-]+#token=[A-Za-z0-9_-]+/)?.[0];
  assert.ok(link, 'El mensaje incluye un enlace de prueba');
  const address = new URL(link);
  assert.equal(address.origin, origin);
  assert.equal(address.pathname, pathname);
  return address;
}

async function waitForMail(messages, count) {
  for (let attempt = 0; attempt < 100 && messages.length < count; attempt++) await pause(100);
  assert.equal(messages.length, count, 'Cada solicitud genera exactamente un mensaje');
  return messages.at(-1);
}

const locales = {
  es: {
    invited: 'Te invitaron a crear tu cuenta', reset: 'Recibimos una solicitud para crear',
    account: 'Cuenta creada', invalid: 'Enlace no válido', updated: /Contraseña actualizada/,
    retry: 'Pedir un enlace nuevo',
  },
  en: {
    invited: 'You have been invited to create your Elevation account', reset: 'We received a request to create',
    account: 'Account created', invalid: 'Link not valid', updated: /Password updated/,
    retry: 'Request a new link',
  },
};

async function main() {
  assert.ok(process.env.ES434_TEST_DATABASE_URL, 'Indica el PostgreSQL desechable en ES434_TEST_DATABASE_URL');
  const database = new URL(process.env.ES434_TEST_DATABASE_URL);
  assert.equal(database.hostname, '127.0.0.1', 'Se admite solo PostgreSQL local');
  const cleanup = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'es434-'));
  try {
    const mailbox = await testMailbox(cleanup);
    const { startRealApi } = backend('./test/support/realApi.cjs');
    const { base, mkUser, http, q } = await startRealApi({ after: fn => cleanup.push(fn) }, {
      envVar: 'ES434_TEST_DATABASE_URL', prefix: 'es434', useRealMail: true,
    });
    const admin = await mkUser('superadmin');
    const dist = path.join(tmp, 'dist');
    const build = spawnSync(process.execPath, [path.join(frontend, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist], {
      cwd: frontend, encoding: 'utf8', env: { ...process.env, VITE_BACKEND_URL: '', VITE_ENABLE_LANDING_V7: 'true' },
    });
    assert.equal(build.status, 0, 'Debe compilar la aplicación con v7 activa');
    const { preview } = await import(pathToFileURL(require.resolve('vite')).href);
    const web = await preview({ configFile: false, root: frontend, logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', proxy: { '/api': base } } });
    cleanup.push(() => close(web.httpServer));
    const origin = `http://127.0.0.1:${web.httpServer.address().port}`;
    process.env.APP_BASE_URL = origin;
    const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
    const browser = await chromium.launch();
    cleanup.push(() => browser.close());

    for (const [locale, copy] of Object.entries(locales)) {
      const email = `es434-${random()}@example.test`;
      const before = `A9!z${random()}`;
      const after = `B8!y${random()}`;
      const context = await browser.newContext({ locale, viewport: { width: locale === 'es' ? 390 : 1280, height: 900 } });
      const external = [];
      await context.addInitScript(lang => localStorage.setItem('elv_lang', lang), locale);
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        external.push(url.origin);
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const submit = () => page.locator('form button[type=submit]').click();

      let count = mailbox.length + 1;
      const invitation = await http(admin, 'POST', '/api/admin/invitations', { email, role: 'user', locale, requestId: `es434-${random()}` });
      assert.equal(invitation.status, 201, 'La API crea la invitación');
      assert.equal(invitation.body.emailSent, true, 'SMTP acepta el correo de invitación');
      const invite = mailLink(await waitForMail(mailbox, count), email, origin, '/accept-invitation', copy.invited);
      await page.goto(invite.href);
      await page.waitForFunction(() => !location.hash);
      await page.locator('#invite-name').fill('Persona Sintética');
      await page.locator('#invite-password').fill(before);
      await page.locator('#access-adult').check();
      await page.locator('#access-terms').check();
      await submit();
      await page.getByRole('heading', { name: copy.account, exact: true }).waitFor();
      await page.goto(origin + '/login');
      await page.locator('#access-email').fill(email);
      await page.locator('#access-password').fill(before);
      const firstLogin = page.waitForResponse(response => new URL(response.url()).pathname === '/api/login');
      await submit();
      assert.equal((await firstLogin).status(), 200, 'La cuenta invitada inicia sesión');
      await page.waitForURL(url => url.pathname.startsWith('/app'));
      await context.clearCookies();
      await page.evaluate(() => { const lang = localStorage.getItem('elv_lang'); localStorage.clear(); localStorage.setItem('elv_lang', lang); });
      console.log(`OK ${locale.toUpperCase()}: invitación recibida, cuenta creada e inicio de sesión`);

      async function requestReset() {
        count++;
        await page.goto(origin + '/forgot-password');
        await page.locator('#reset-email').fill(email);
        const requested = page.waitForResponse(response => new URL(response.url()).pathname === '/api/password-reset/request');
        await submit();
        assert.equal((await requested).status(), 202, 'La API acepta la solicitud de recuperación');
        return mailLink(await waitForMail(mailbox, count), email, origin, '/reset-password', copy.reset);
      }
      async function useReset(link, password, status) {
        await page.goto('about:blank'); // Abrir desde el correo carga un documento nuevo, incluso si es el mismo enlace.
        await page.goto(link.href);
        await page.waitForFunction(() => !location.hash);
        await page.locator('#reset-password').fill(password);
        const outcome = page.waitForResponse(response => new URL(response.url()).pathname === '/api/password-reset/confirm');
        await submit();
        assert.equal((await outcome).status(), status, 'El servidor aplica o rechaza el enlace según su estado');
      }
      async function confirmRecoveryExit() {
        await page.getByRole('heading', { name: copy.invalid, exact: true }).waitFor();
        assert.equal(await page.getByRole('link', { name: copy.retry, exact: true }).getAttribute('href'), '/forgot-password');
      }
      const link = await requestReset();
      await useReset(link, after, 200);
      await page.getByText(copy.updated).first().waitFor();
      assert.equal((await http(null, 'POST', '/api/login', { email, password: before })).status, 401, 'La clave anterior deja de servir');
      assert.equal((await http(null, 'POST', '/api/login', { email, password: after })).status, 200, 'La clave nueva permite iniciar sesión');
      console.log(`OK ${locale.toUpperCase()}: correo recibido, contraseña cambiada e inicio de sesión con la clave nueva`);
      await useReset(link, after, 400);
      await confirmRecoveryExit();
      const expired = await requestReset();
      const tokenHash = createHash('sha256').update(new URLSearchParams(expired.hash.slice(1)).get('token')).digest('hex');
      const expiredRows = await q('UPDATE "PasswordResets" SET "expiresAt" = NOW() - INTERVAL \'1 minute\' WHERE "tokenHash" = $1 AND "usedAt" IS NULL RETURNING id', [tokenHash]);
      assert.equal(expiredRows.length, 1, 'Solo vence el enlace sintético recién emitido');
      await useReset(expired, after, 400);
      await confirmRecoveryExit();
      assert.equal(external.length, 0, 'La prueba no carga recursos fuera de loopback');
      console.log(`OK ${locale.toUpperCase()}: los enlaces usado y vencido ofrecen solicitar otro`);
      await context.close();
    }
    assert.equal(mailbox.length, 6, 'Dos invitaciones y cuatro correos de recuperación');
    console.log('ES-434: 6 correos recibidos en SMTP local. Recorridos completos en ES y EN.');
  } finally {
    const failures = [];
    for (const stop of cleanup.reverse()) {
      try { await stop(); } catch { failures.push('No se pudo cerrar un servicio de prueba'); }
    }
    const resolved = fs.realpathSync(tmp);
    assert.equal(path.dirname(resolved), fs.realpathSync(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('es434-'));
    fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 3 });
    assert.deepEqual(failures, [], 'Deben cerrarse todos los servicios de prueba');
  }
}

main().catch(error => {
  const message = String(error.message)
    .replace(/(token=)[\w-]+/gi, '$1[oculto]')
    .replace(/es434-[0-9a-f]+@example\.test/gi, '[cuenta sintética]')
    .replace(/[AB][89]![zy][0-9a-f]+/g, '[clave sintética]');
  console.error(message);
  process.exitCode = 1;
});
