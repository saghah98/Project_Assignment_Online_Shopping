const nodemailer = require('nodemailer');
const cfg = require('./config');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  if (!cfg.smtp.host) {
    // Mode développement : rien n'est envoyé, le message est seulement construit
    console.warn('[mail] SMTP_HOST vide : les e-mails sont simulés (affichés dans la console)');
    transporter = nodemailer.createTransport({ jsonTransport: true });
  } else {
    transporter = nodemailer.createTransport({
      host: cfg.smtp.host,
      port: cfg.smtp.port,
      secure: cfg.smtp.port === 465,
      auth: cfg.smtp.user ? { user: cfg.smtp.user, pass: cfg.smtp.pass } : undefined,
      pool: true,
      maxConnections: 3,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
  }
  return transporter;
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const money = (n) =>
  `${new Intl.NumberFormat('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n))} DA`;

async function sendMail({ to, subject, text, html }) {
  const info = await getTransporter().sendMail({ from: cfg.smtp.from, to, subject, text, html });
  console.log(`[mail] "${subject}" -> ${to}${cfg.smtp.host ? '' : ' (simulé)'}`);
  return info;
}

function sendWelcomeEmail(user) {
  const name = escapeHtml(user.display_name || user.username || user.email);
  return sendMail({
    to: user.email,
    subject: 'Bienvenue sur la boutique',
    text: `Bonjour ${user.display_name || user.username || user.email},\n\nVotre compte a bien été confirmé.\n\nÀ bientôt !`,
    html: `<h2>Bienvenue, ${name} !</h2><p>Votre compte a bien été confirmé.</p><p>À bientôt sur la boutique.</p>`,
  });
}

function sendConfirmationEmail(user, link) {
  const name = escapeHtml(user.display_name || user.username || user.email);
  const safeLink = escapeHtml(link);
  return sendMail({
    to: user.email,
    subject: 'Confirmez votre compte PANTA STORE',
    text: `Bonjour ${user.display_name || user.username || user.email},\n\nConfirmez votre compte en ouvrant ce lien :\n${link}\n\nSi vous n'êtes pas à l'origine de cette inscription, ignorez cet e-mail.`,
    html: `<h2>Bonjour ${name},</h2><p>Confirmez votre compte PANTA STORE :</p><p><a href="${safeLink}">Confirmer mon compte</a></p><p>Si vous n'êtes pas à l'origine de cette inscription, ignorez cet e-mail.</p>`,
  });
}

function sendOrderConfirmation(user, order) {
  const name = user.display_name || user.username || user.email;
  const lines = order.items
    .map((i) => `- ${i.name} x${i.quantity} : ${money(i.unitPrice * i.quantity)}`)
    .join('\n');
  const rows = order.items
    .map(
      (i) =>
        `<tr><td>${escapeHtml(i.name)}</td><td align="center">${i.quantity}</td>` +
        `<td align="right">${money(i.unitPrice)}</td><td align="right">${money(i.unitPrice * i.quantity)}</td></tr>`
    )
    .join('');
  return sendMail({
    to: user.email,
    subject: `Confirmation de votre commande n°${order.id}`,
    text: `Bonjour ${name},\n\nVotre commande n°${order.id} est confirmée.\n\n${lines}\n\nTotal : ${money(order.total)}\n`,
    html:
      `<h2>Commande n°${order.id} confirmée</h2>` +
      `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse">` +
      `<tr><th>Produit</th><th>Qté</th><th>Prix unitaire</th><th>Sous-total</th></tr>${rows}</table>` +
      `<p><strong>Total : ${money(order.total)}</strong></p>`,
  });
}

function sendPasswordReset(user, link) {
  return sendMail({
    to: user.email,
    subject: 'Réinitialisation de votre mot de passe',
    text: `Pour choisir un nouveau mot de passe, ouvrez ce lien (valable 15 minutes) :\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
    html:
      `<p>Pour choisir un nouveau mot de passe, cliquez sur ce lien (valable 15 minutes) :</p>` +
      `<p><a href="${escapeHtml(link)}">Réinitialiser mon mot de passe</a></p>` +
      `<p>Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p>`,
  });
}

/*
 * Envoi "fire and forget" : une panne SMTP ne doit JAMAIS faire échouer
 * une inscription ou une commande déjà enregistrée.
 */
function safeSend(label, promise) {
  promise.catch((err) => console.error(`[mail] échec (${label}) :`, err.message));
}

module.exports = { sendWelcomeEmail, sendConfirmationEmail, sendOrderConfirmation, sendPasswordReset, safeSend };
