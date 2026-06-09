// advance-new-order-system — Apps Script web app (Phase 3: attachments)
// ─────────────────────────────────────────────────────────────────────────────
// Setup:
// 1. Open https://script.google.com → New project.
// 2. Replace the contents of Code.gs with this file.
// 3. Replace the SECRET below with the value shown on your app's Settings page.
// 4. Click Deploy → New deployment.
//      - Type:        Web app
//      - Execute as:  Me
//      - Who has access: Anyone
//    Approve the OAuth scopes when prompted (this script needs to send email
//    on your behalf via MailApp).
// 5. Copy the resulting deployment URL and paste it into Settings → Apps Script
//    Web App URL. Save.
// 6. Click "Test connection" in Settings to confirm a real email arrives.
//
// If you previously deployed an older version: use Deploy → NEW deployment, not
// "Manage deployments → Edit". Editing existing deployments has been observed
// to keep stale access settings even after they appear to change.
//
// Quotas:
//   - Workspace Gmail: 1500 sends/day
//   - Free Gmail:      100 sends/day
//
// ─────────────────────────────────────────────────────────────────────────────

const SECRET = 'PASTE_THE_SAME_SECRET_HERE';

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);

    if (body.secret !== SECRET) {
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var opts = {
      to: (body.recipients || []).join(','),
      subject: body.subject,
      body: body.body,
      name: 'Client Support',
      replyTo: 'clientsupport@matchcraft.com',
    };
    // Send from the alias connected to this Google account.
    // The alias "Client Support <clientsupport@matchcraft.com>" must already
    // exist in Gmail Settings → Accounts. GmailApp.sendEmail supports `from`
    // only for aliases; MailApp does not, so we switch to GmailApp here.
    var useAlias = false;
    try {
      var aliases = GmailApp.getAliases();
      for (var i = 0; i < aliases.length; i++) {
        if (aliases[i].indexOf('clientsupport@matchcraft.com') !== -1) {
          useAlias = true;
          break;
        }
      }
    } catch (_) {}
    if (useAlias) {
      opts.from = 'clientsupport@matchcraft.com';
    }

    if (body.attachment && body.attachment.base64 && body.attachment.name) {
      opts.attachments = [Utilities.newBlob(
        Utilities.base64Decode(body.attachment.base64),
        body.attachment.mime || 'application/octet-stream',
        body.attachment.name
      )];
    }

    if (useAlias) {
      GmailApp.sendEmail(opts.to, opts.subject, opts.body, {
        from: opts.from,
        name: opts.name,
        replyTo: opts.replyTo,
        attachments: opts.attachments || [],
      });
    } else {
      MailApp.sendEmail(opts);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
