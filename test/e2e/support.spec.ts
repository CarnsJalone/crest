/** Support › Trusted Contacts: add someone, turn it on, and ride a wave by texting them. */
import { test, expect } from './fixtures';
import { newWave } from './support/wave';

// A headless browser cannot follow `sms:`: record the link and stop it (the app's own
// listener still runs, which is what starts the break).
const RECORD_SMS = `window.__sms = [];
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="sms:"]');
    if (a) { window.__sms.push(a.getAttribute('href')); e.preventDefault(); }
  }, true);`;

test(
  'a contact added and turned on is offered as a break',
  { tag: '@layout' },
  async ({ page, context, api }) => {
    await context.addInitScript(RECORD_SMS);
    await page.goto('/support/trusted-contacts');
    await expect(page.getByText('Nobody here yet.')).toBeVisible();

    await page.getByRole('button', { name: 'Add a contact' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add a contact' });
    await sheet.getByLabel('Name').fill('Ada');
    await sheet.getByLabel('Cell number').fill('555');
    await expect(sheet.getByText("That's too short to be a phone number.")).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
    await sheet.getByLabel('Cell number').fill('+1 555 010 0199');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('button', { name: 'Edit Ada' })).toBeVisible();

    const offer = page.getByRole('switch', { name: 'Offer it as a break' });
    await offer.click();
    await expect(offer).toBeChecked();
    const prepopulate = page.getByRole('switch', { name: 'Pre-populate the message' });
    await prepopulate.click();
    await expect(page.getByRole('textbox', { name: 'Your message' })).toHaveValue(/riding out/);

    const wave = await newWave(api, 'bored');
    await page.goto(`/s/${wave}/w`);
    await page.getByRole('link', { name: /Reach out to a trusted contact/ }).click();
    await expect(page.getByRole('heading', { name: 'Who do you want to text?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Text', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Text Ada' }).click();
    await expect(page.getByRole('heading', { name: 'Waiting on a reply?' })).toBeVisible();
    const sent = await page.evaluate(() => (window as unknown as { __sms: string[] }).__sms);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^sms:\+15550100199[?&]body=I'm%20riding/);

    await page.getByRole('button', { name: 'I reached out' }).click();
    await expect(page.getByRole('heading', { name: "How's the wave now?" })).toBeVisible();
  },
);

test('the built-in contact break shows its own button texts in Shape', async ({ page }) => {
  await page.goto('/settings/shape/break/reach-out-to-a-contact');
  await expect(page.getByText('Blank uses “Text”.')).toBeVisible();
  await expect(page.getByText('Blank uses “I reached out”.')).toBeVisible();
});
