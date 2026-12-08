import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.location.hash = '#/login';
});

async function signInAs(role: string) {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'Sign in' }, { timeout: 8000 });
  await user.click(screen.getByRole('button', { name: role }));
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  return user;
}

describe('login and role switching', () => {
  it('validates required fields and wrong passwords', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Sign in' }, { timeout: 8000 });
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/Enter your username/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Username/), 'dr.ananya');
    await user.type(screen.getByLabelText(/^Password/), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Incorrect password/);
  });

  it('signs in and shows role-specific navigation', async () => {
    await signInAs('Billing');
    const nav = await screen.findByLabelText('Main navigation', {}, { timeout: 8000 });
    await waitFor(() => expect(within(nav).getByText('Billing')).toBeInTheDocument());
    expect(within(nav).queryByText('Embryology')).toBeNull();
  });

  it('switching role genuinely changes menus', async () => {
    const user = await signInAs('Front Desk');
    const nav = await screen.findByLabelText('Main navigation', {}, { timeout: 8000 });
    expect(within(nav).queryByText('Embryology')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Switch demo role/ }));
    await user.click(screen.getByRole('menuitemradio', { name: /Embryologist/ }));
    await waitFor(() => expect(within(screen.getByLabelText('Main navigation')).getByText('Embryology')).toBeInTheDocument());
    expect(within(screen.getByLabelText('Main navigation')).queryByText('Billing')).toBeNull();
  });

  it('guards modules the role cannot open', async () => {
    await signInAs('Billing');
    await screen.findByLabelText('Main navigation', {}, { timeout: 8000 });
    window.location.hash = '#/embryology';
    expect(await screen.findByText(/is not available to Billing Executive/)).toBeInTheDocument();
  });
});
