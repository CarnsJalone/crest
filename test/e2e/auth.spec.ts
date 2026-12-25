/** Sign-in in a real browser: first run, sign in and out, and what a member can and cannot see. */
import { PINNED } from './support/devices';
import { ADMIN, expect, test } from './fixtures';
import type { Page } from '@playwright/test';

// A new install: no account yet, so the page starts signed out.
test.use({ own: { fresh: true } });

async function createAdmin(page: Page, url: string, name?: string) {
  await page.goto(url);
  await page.getByLabel('Username').fill(ADMIN.username);
  if (name) await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Password', { exact: true }).fill(ADMIN.password);
  await page.getByLabel('Password again').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: /Waters are calm right now/ })).toBeVisible();
}

async function signIn(page: Page, username: string, password: string) {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test.describe('first run', () => {
  test.use({ strictErrors: false }); // a wrong password is a 401 the browser logs

  test('makes the admin, signs out and in again', async ({ page, site }) => {
    await page.goto('/reports'); // a signed-out visit to a page lands on the first-run setup
    await expect(page.getByRole('heading', { name: "Let's set up your account." })).toBeVisible();
    await createAdmin(page, '/reports', 'Sam');

    await page.goto('/settings/account');
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();

    await page.goto('/settings/users'); // remembered: signing in comes back to Users
    await expect(page).toHaveURL(`${site.url}/login?next=%2Fsettings%2Fusers`);
    await signIn(page, ADMIN.username, 'not the password');
    await expect(page.getByRole('alert')).toContainText("don't match");
    await signIn(page, ADMIN.username, ADMIN.password);
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
  });
});

test.describe('a member', () => {
  test.use({ ...PINNED['desktop-1366'], strictErrors: false }); // signing out leaves a 401 behind

  test('does not see admin pages', { tag: '@pinned' }, async ({ page, site }) => {
    await createAdmin(page, '/');

    await page.goto('/settings/users');
    await page.getByRole('button', { name: 'Add a user' }).click();
    await page.getByLabel('Username').fill('jo');
    await page.getByLabel('Name', { exact: true }).fill('Jo');
    await page.getByLabel('Password', { exact: true }).fill('tide pools at dawn');
    await page.getByRole('button', { name: 'Add user' }).click();
    await expect(page.getByText('Jo', { exact: true })).toBeVisible();
    await page.goto('/settings/account');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();

    await signIn(page, 'jo', 'tide pools at dawn');
    await expect(page.getByRole('button', { name: /Waters are calm right now/ })).toBeVisible();
    await page.goto('/settings');
    await expect(page.getByRole('link', { name: 'Account' }).first()).toBeVisible();
    for (const hidden of ['Users', 'Shape', 'General']) {
      await expect(page.locator('main').getByRole('link', { name: hidden })).toHaveCount(0);
    }
    await page.goto('/settings/users'); // a member typing the address is sent home
    await expect(page).toHaveURL(`${site.url}/`);
  });
});
