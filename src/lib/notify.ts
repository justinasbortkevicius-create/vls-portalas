import 'server-only';

/**
 * El. laiškai per įmonės Microsoft 365 (Graph API, be papildomų mokamų paslaugų).
 * Reikia Entra ID programos su teise Mail.Send (application) ir pašto dėžutės, iš kurios siunčiama.
 * Jei nenustatyta – laiškas nesiunčiamas, portalas veikia toliau.
 */
export async function sendMail(to: string | string[] | undefined | null, subject: string, text: string) {
  const list = (Array.isArray(to) ? to : [to]).flatMap((x) => (x ?? '').split(',')).map((x) => x.trim()).filter(Boolean);
  const { MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MAIL_FROM } = process.env;
  if (!list.length || !MS_TENANT_ID || !MS_CLIENT_ID || !MS_CLIENT_SECRET || !MAIL_FROM) return false;
  try {
    const tok = await fetch(`https://login.microsoftonline.com/${MS_TENANT_ID}/oauth2/v2.0/token`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: MS_CLIENT_ID, client_secret: MS_CLIENT_SECRET, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
    }).then((r) => r.json());
    const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(MAIL_FROM)}/sendMail`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { subject, body: { contentType: 'Text', content: text + `\n\nPortalas: ${process.env.PORTAL_URL ?? ''}` }, toRecipients: list.map((a) => ({ emailAddress: { address: a } })) }, saveToSentItems: false }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
