// English needs a singular form when count is 1; Indonesian does not
// inflect nouns, so it uses one form for every count.
export const enSingular: Record<string, string> = {
  'This bill has {count} payments. Void those payments first; then the bill can be voided.': 'This bill has 1 payment. Void that payment first; then the bill can be voided.',
  'This invoice has {count} payments. Void those payments first; then the invoice can be voided.': 'This invoice has 1 payment. Void that payment first; then the invoice can be voided.',
  '{count} accounts': '1 account',
  '{count} bills are past their due date': '1 bill is past its due date',
  '{count} bills dated in this period are not approved yet.': '1 bill dated in this period is not approved yet.',
  '{count} bills due in the next 7 days': '1 bill due in the next 7 days',
  '{count} bills waiting for your approval': '1 bill waiting for your approval',
  '{count} draft invoices are dated in this period.': '1 draft invoice is dated in this period.',
  '{count} draft journals are dated in this period and will not be included.': '1 draft journal is dated in this period and will not be included.',
  '{count} draft journals to review and post': '1 draft journal to review and post',
  '{count} earlier periods are still open. Close them first, oldest first.': '1 earlier period is still open. Close it first.',
  '{count} invoices could not be emailed': '1 invoice could not be emailed',
  '{count} of your bills were returned with comments': '1 of your bills was returned with comments',
  '{count} of your draft journals are waiting for an accountant': '1 of your draft journals is waiting for an accountant',
  '{count} overdue invoices to follow up': '1 overdue invoice to follow up',
  '{count} past periods are still open. Close the month when it is reviewed.': '1 past period is still open. Close the month when it is reviewed.',
  '{count} posted journals do not balance.': '1 posted journal does not balance.',
}
