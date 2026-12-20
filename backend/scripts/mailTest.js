require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { sendMail, validateMailConfig } = require('../services/mailer');

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run mail:test when NODE_ENV=production');
  process.exit(1);
}

const recipient = (process.argv[2] || '').trim();
if (!recipient || recipient.includes(',') || /[\r\n]/.test(recipient) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
  console.error('Usage: npm run mail:test -- you@example.com');
  process.exit(1);
}

validateMailConfig();

(async () => {
  const result = await sendMail({
    to: recipient,
    subject: 'Lost & Found Mail Diagnostic Test',
    text: 'This is a diagnostic test email from Lost & Found.',
    html: '<p>This is a diagnostic test email from <strong>Lost &amp; Found</strong>.</p>',
  });
  console.log('Diagnostic result:', {
    transport: result.transport || process.env.MAIL_TRANSPORT || 'console',
    ok: result.ok,
    ...(result.reason ? { reason: result.reason } : {}),
    ...(result.hint ? { hint: result.hint } : {}),
  });
  process.exitCode = result.ok ? 0 : 1;
})();
