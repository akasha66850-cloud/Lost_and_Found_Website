const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const capSubjectPart = (str, max = 80) =>
  String(str ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, max);

const getClientUrl = () => {
  const raw = process.env.CLIENT_URL || 'http://localhost:5173';
  return raw.split(',')[0].trim().replace(/\/$/, '');
};

const wrapHtml = (title, bodyHtml) => `
<!DOCTYPE html>
<html>
  <body style="margin:0;padding:24px;background:#0f0e17;color:#e8e6f0;font-family:Arial,sans-serif;line-height:1.5;">
    <div style="max-width:560px;margin:0 auto;background:#1a1830;border:1px solid #2e2b4f;border-radius:12px;padding:24px;">
      <h2 style="margin:0 0 12px;color:#ffffff;font-size:18px;">${escapeHtml(title)}</h2>
      ${bodyHtml}
      <hr style="border:none;border-top:1px solid #2e2b4f;margin:20px 0;" />
      <p style="margin:0;font-size:12px;color:#9590b0;">
        Lost &amp; Found Campus Portal · You can manage email preferences from your dashboard.
      </p>
    </div>
  </body>
</html>`;

const claimReceivedEmail = ({ itemName, claimantName, kind, proofPreview }) => {
  const dashboardUrl = `${getClientUrl()}/#/dashboard`;
  const kindLabel = kind === 'found_report' ? 'Found Report' : 'Ownership Claim';
  const snippet = String(proofPreview || '').trim().slice(0, 200);
  const subject = `New ${kindLabel}: ${capSubjectPart(itemName)}`;

  const html = wrapHtml(
    'New Response on Your Item',
    `<p style="margin:0 0 10px;"><strong>${escapeHtml(claimantName)}</strong> submitted a ${escapeHtml(kindLabel)} for <strong>${escapeHtml(itemName)}</strong>.</p>
     <p style="margin:0 0 12px;padding:10px;background:#121024;border-radius:8px;color:#d6d3e6;">${escapeHtml(snippet)}</p>
     <p style="margin:0;"><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:10px 16px;background:#6c63ff;color:#ffffff;text-decoration:none;border-radius:8px;">Review in Dashboard</a></p>`
  );

  const text = `${claimantName} submitted a ${kindLabel} for "${itemName}".

Preview: ${snippet}

Review in Dashboard: ${dashboardUrl}`;
  return { subject, html, text };
};

const claimApprovedEmail = ({
  itemName,
  responseNote,
  ownerName,
  ownerEmail,
  handoverPoint,
  deadline,
}) => {
  const dashboardUrl = `${getClientUrl()}/#/dashboard`;
  const deadlineText = deadline ? new Date(deadline).toDateString() : '7 days from approval';
  const subject = `Claim Approved: ${capSubjectPart(itemName)}`;

  const html = wrapHtml(
    'Your Claim Was Approved',
    `<p style="margin:0 0 10px;">Your response for <strong>${escapeHtml(itemName)}</strong> has been approved.</p>
     ${responseNote ? `<p style="margin:0 0 10px;"><strong>Owner note:</strong> ${escapeHtml(responseNote)}</p>` : ''}
     <div style="margin:12px 0;padding:12px;background:#121024;border:1px solid #10b981;border-radius:8px;">
       <p style="margin:0 0 4px;"><strong>Owner:</strong> ${escapeHtml(ownerName)} (${escapeHtml(ownerEmail)})</p>
       ${handoverPoint ? `<p style="margin:0 0 4px;"><strong>Handover Point:</strong> ${escapeHtml(handoverPoint)}</p>` : ''}
       <p style="margin:0;"><strong>Handover Deadline:</strong> ${escapeHtml(deadlineText)}</p>
     </div>
     <p style="margin:0;"><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:10px 16px;background:#10b981;color:#ffffff;text-decoration:none;border-radius:8px;">Confirm Handover in Dashboard</a></p>`
  );

  const text =
    `Your claim for "${itemName}" was approved.
` +
    (responseNote ? `Owner note: ${responseNote}
` : '') +
    `Owner contact: ${ownerName} (${ownerEmail})
` +
    (handoverPoint ? `Handover point: ${handoverPoint}
` : '') +
    `Deadline: ${deadlineText}
` +
    `Dashboard: ${dashboardUrl}`;

  return { subject, html, text };
};

const claimOnHoldEmail = ({ itemName }) => {
  const subject = `Claim On Hold: ${capSubjectPart(itemName)}`;
  const msg = `"${itemName}" is on hold while another handover is in progress. You will be notified if it becomes available again.`;
  const html = wrapHtml('Item Currently On Hold', `<p style="margin:0;">${escapeHtml(msg)}</p>`);
  return { subject, html, text: msg };
};

const claimRejectedEmail = ({ itemName, responseNote }) => {
  const subject = `Claim Update: ${capSubjectPart(itemName)}`;
  const html = wrapHtml(
    'Claim Not Approved',
    `<p style="margin:0 0 10px;">Your claim for <strong>${escapeHtml(itemName)}</strong> was not approved.</p>
     ${responseNote ? `<p style="margin:0;"><strong>Note:</strong> ${escapeHtml(responseNote)}</p>` : ''}`
  );
  const text =
    `Your claim for "${itemName}" was not approved.` +
    (responseNote ? `
Note: ${responseNote}` : '');
  return { subject, html, text };
};

const handoverReminderEmail = ({ itemName, deadline }) => {
  const dashboardUrl = `${getClientUrl()}/#/dashboard`;
  const deadlineText = deadline ? new Date(deadline).toDateString() : 'soon';
  const subject = `Handover Reminder: ${capSubjectPart(itemName)}`;
  const html = wrapHtml(
    'Handover Confirmation Reminder',
    `<p style="margin:0 0 10px;">Please confirm your handover for <strong>${escapeHtml(itemName)}</strong> before <strong>${escapeHtml(deadlineText)}</strong>.</p>
     <p style="margin:0;"><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:10px 16px;background:#6c63ff;color:#ffffff;text-decoration:none;border-radius:8px;">Open Dashboard</a></p>`
  );
  const text = `Reminder: please confirm your handover for "${itemName}" before ${deadlineText}. Dashboard: ${dashboardUrl}`;
  return { subject, html, text };
};

const handoverFailedEmail = ({ itemName, reason }) => {
  const dashboardUrl = `${getClientUrl()}/#/dashboard`;
  const subject = `Handover Failed: ${capSubjectPart(itemName)}`;
  const html = wrapHtml(
    'Handover Marked as Failed',
    `<p style="margin:0 0 10px;">The handover for <strong>${escapeHtml(itemName)}</strong> failed and the item is open again.</p>
     ${reason ? `<p style="margin:0 0 10px;"><strong>Reason:</strong> ${escapeHtml(reason)}</p>` : ''}
     <p style="margin:0;"><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:10px 16px;background:#6c63ff;color:#ffffff;text-decoration:none;border-radius:8px;">View in Dashboard</a></p>`
  );
  const text =
    `The handover for "${itemName}" failed and the item is open again.` +
    (reason ? `
Reason: ${reason}` : '') +
    `
Dashboard: ${dashboardUrl}`;
  return { subject, html, text };
};

const handoverCompletedEmail = ({ itemName }) => {
  const subject = `Handover Completed: ${capSubjectPart(itemName)}`;
  const msg = `Both parties confirmed the handover for "${itemName}". The item is now marked as returned.`;
  const html = wrapHtml('Handover Completed', `<p style="margin:0;">${escapeHtml(msg)}</p>`);
  return { subject, html, text: msg };
};


const passwordResetEmail = ({ name, resetToken }) => {
  const resetUrl = `${getClientUrl()}/#/reset-password?token=${encodeURIComponent(resetToken)}`;
  const subject = 'Reset Your Password - Lost & Found';
  const html = wrapHtml(
    'Password Reset Request',
    `<p style="margin:0 0 10px;">Hi ${escapeHtml(name || 'there')},</p>
     <p style="margin:0 0 12px;">We received a request to reset your password. This link expires in <strong>30 minutes</strong>.</p>
     <p style="margin:0 0 12px;"><a href="${escapeHtml(resetUrl)}" style="display:inline-block;padding:10px 16px;background:#6c63ff;color:#ffffff;text-decoration:none;border-radius:8px;">Reset Password</a></p>
     <p style="margin:0;font-size:12px;color:#9590b0;">If you did not request this, you can safely ignore this email.</p>`
  );
  const text = `Hi ${name || 'there'},

Reset your password (valid for 30 minutes): ${resetUrl}

If you did not request this, ignore this email.`;
  return { subject, html, text };
};

module.exports = {
  passwordResetEmail,
  escapeHtml,
  claimReceivedEmail,
  claimApprovedEmail,
  claimOnHoldEmail,
  claimRejectedEmail,
  handoverReminderEmail,
  handoverFailedEmail,
  handoverCompletedEmail,
};
