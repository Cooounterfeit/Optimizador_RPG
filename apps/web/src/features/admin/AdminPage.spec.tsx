import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AuthProvider } from '../auth/AuthProvider';
import { RequireAdmin, RequireSession } from '../auth/guards';
import { fakeAuthService, SAMPLE_USER } from '../auth/test-auth';
import {
  getOptimizerRepository,
  setOptimizerRepository,
  type OptimizerRepository,
} from '../optimizer/optimizer-repository';

import {
  getAdminRepository,
  setAdminRepository,
  type AdminOptimizer,
  type AdminReport,
  type AdminRepository,
} from './admin-repository';
import { AdminPage } from './AdminPage';

const ADMIN = { ...SAMPLE_USER, isAdmin: true };
const hace = new Date().toISOString();

let llamadas: string[];
let reports: AdminReport[];
let optimizers: AdminOptimizer[];

const adminRepo = (overrides: Partial<AdminRepository> = {}): AdminRepository => ({
  async stats() {
    return { users: 12, optimizers: optimizers.length, published: 1, votes: 30 };
  },
  async activity() {
    return { optimizers: [hace, hace], users: [hace], votes: [] };
  },
  async optimizerGames() {
    return ['Juego', 'Juego', 'Otro'];
  },
  async topOptimizers() {
    return optimizers.filter((row) => row.score > 0);
  },
  async openReports() {
    return reports;
  },
  async setReportStatus(id, status) {
    llamadas.push(`report ${id} ${status}`);
    reports = reports.filter((report) => report.id !== id);
  },
  async recentOptimizers() {
    return optimizers;
  },
  ...overrides,
});

const realAdmin = getAdminRepository();
const realOptimizers = getOptimizerRepository();

beforeEach(() => {
  llamadas = [];
  reports = [
    {
      id: 'r1',
      reason: 'spam',
      detail: 'Lleno de enlaces',
      createdAt: hace,
      reporter: 'beto',
      optimizer: { id: 'o1', name: 'Spam build', published: true },
    },
  ];
  optimizers = [
    { id: 'o1', name: 'Spam build', gameName: 'Juego', author: 'carla', published: true, score: 2, createdAt: hace },
    { id: 'o2', name: 'Borrador', gameName: 'Juego', author: 'dani', published: false, score: 0, createdAt: hace },
  ];
  setAdminRepository(adminRepo());
  setOptimizerRepository({
    ...realOptimizers,
    async setPublished(id, published) {
      llamadas.push(`published ${id} ${published}`);
      optimizers = optimizers.map((row) => (row.id === id ? { ...row, published } : row));
    },
    async deleteOptimizer(id) {
      llamadas.push(`delete ${id}`);
      optimizers = optimizers.filter((row) => row.id !== id);
    },
  } as OptimizerRepository);
});

afterEach(() => {
  setAdminRepository(realAdmin);
  setOptimizerRepository(realOptimizers);
});

const renderAdmin = (user: typeof ADMIN | typeof SAMPLE_USER | null = ADMIN) =>
  render(
    <AuthProvider service={fakeAuthService({ initialUser: user }).service}>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <RequireSession>
                <RequireAdmin>
                  <AdminPage />
                </RequireAdmin>
              </RequireSession>
            }
          />
          <Route path="/" element={<p>hub</p>} />
          <Route path="/login" element={<p>login</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

describe('panel de administracion', () => {
  it('muestra las cifras de la comunidad', async () => {
    renderAdmin();
    const usuarios = await screen.findByText('Users', { selector: 'dt' });
    expect(usuarios.nextElementSibling?.textContent).toBe('12');
    expect(screen.getByText('Private', { selector: 'dt' }).nextElementSibling?.textContent).toBe('1');
    expect(screen.getByText('Open reports', { selector: 'dt' }).nextElementSibling?.textContent).toBe('1');
  });

  it('muestra la actividad de la semana y los graficos', async () => {
    renderAdmin();
    expect(await screen.findByText('+2 last 7 days')).toBeTruthy();
    expect(screen.getByText('50% of all')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Optimizers by game' })).toBeTruthy();
    // La tabla accesible del grafico por juego: Juego 2, Otro 1.
    const tabla = screen.getByRole('heading', { name: 'Optimizers by game' }).closest('section') as HTMLElement;
    expect(within(tabla).getAllByRole('row').map((row) => row.textContent)).toEqual(['optimizers', 'Juego2', 'Otro1']);
  });

    it('un reporte se marca revisado y sale de la cola', async () => {
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Mark reviewed' }));

    expect(await screen.findByText('No open reports. Nothing to moderate.')).toBeTruthy();
    expect(llamadas).toEqual(['report r1 reviewed']);
  });

  it('despublica desde la tabla', async () => {
    renderAdmin();
    const fila = (await screen.findByRole('link', { name: 'Borrador' })).closest('tr');
    fireEvent.click(within(fila as HTMLElement).getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(llamadas).toEqual(['published o2 true']));
  });

  it('borrar pide confirmacion antes de llamar al servidor', async () => {
    renderAdmin();
    const fila = (await screen.findByRole('link', { name: 'Borrador' })).closest('tr');
    fireEvent.click(within(fila as HTMLElement).getByRole('button', { name: 'Delete' }));
    expect(llamadas).toEqual([]);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete it' }));
    await waitFor(() => expect(llamadas).toEqual(['delete o2']));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Borrador' })).toBeNull());
  });

  it('si una accion falla lo dice y no cambia nada', async () => {
    setAdminRepository(
      adminRepo({
        async setReportStatus() {
          throw new Error('rechazado');
        },
      }),
    );
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
  });

  it('un usuario sin el rol vuelve al hub', async () => {
    renderAdmin(SAMPLE_USER);
    expect(await screen.findByText('hub')).toBeTruthy();
  });

  it('sin sesion pide iniciarla', async () => {
    renderAdmin(null);
    expect(await screen.findByText('login')).toBeTruthy();
  });
});
