import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { AuthPage } from '../pages/AuthPage';
import { getStoredToken, setStoredToken } from '../lib/api';

describe('AuthPage', () => {
  beforeEach(() => {
    setStoredToken(null);
    vi.restoreAllMocks();
  });

  it('switches between Sign In and Create Account tabs with proper autocomplete attributes', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/auth']}>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<AuthPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    const pwdInput = screen.getByLabelText(/^Password$/i);
    expect(pwdInput).toHaveAttribute('autocomplete', 'current-password');

    await user.click(screen.getByRole('tab', { name: /Create Account/i }));

    expect(screen.getByLabelText(/Full name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password$/i)).toHaveAttribute('autocomplete', 'new-password');
  });

  it('launches demo portfolio on 1-click Explore Demo Portfolio button', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/auth/demo')) {
        return new Response(
          JSON.stringify({
            token: 'demo-jwt-token',
            user: {
              id: 'u-demo',
              email: 'demo@redfox.ai',
              name: 'Demo Analyst',
              role: 'demo',
              isDemo: true,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          user: {
            id: 'u-demo',
            email: 'demo@redfox.ai',
            name: 'Demo Analyst',
            role: 'demo',
            isDemo: true,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    render(
      <MemoryRouter initialEntries={['/auth']}>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/" element={<div>Dashboard Landed</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /Explore Demo Portfolio/i }));

    await waitFor(() => {
      expect(screen.getByText('Dashboard Landed')).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/auth/demo',
      expect.objectContaining({ method: 'POST' })
    );
    expect(getStoredToken()).toBe('demo-jwt-token');
  });
});
