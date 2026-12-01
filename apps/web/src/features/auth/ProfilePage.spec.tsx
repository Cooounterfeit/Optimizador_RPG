import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setOptimizerRepository } from '../optimizer/optimizer-repository';
import { fakeOptimizerRepository } from '../game/testing';

import { AuthProvider } from './AuthProvider';
import { ProfilePage } from './ProfilePage';
import { copy } from '../catalog/copy';
import { fakeAuthService, SAMPLE_USER } from './test-auth';

/**
 * La pagina incluye "mis optimizadores", que consulta la nube al montarse. Sin
 * un doble, esa llamada sale al repositorio real y su espera compite con la del
 * test, que es lo que hacia fallar una prueba que no tiene nada que ver. El
 * doble devuelve una lista vacia y el foco vuelve a estar donde estaba.
 */
beforeEach(() => {
  setOptimizerRepository(fakeOptimizerRepository({ listMine: async () => [] }));
});

afterEach(() => {
  setOptimizerRepository(fakeOptimizerRepository());
});

const renderProfile = (
  service = fakeAuthService({ initialUser: SAMPLE_USER }).service,
) =>
  render(
    <AuthProvider service={service}>
      <MemoryRouter initialEntries={['/perfil']}>
        <Routes>
          <Route path="/perfil" element={<ProfilePage />} />
          <Route path="/" element={<p>hub</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

describe('ProfilePage', () => {
  it('muestra el correo en solo lectura', async () => {
    renderProfile();

    const email = (await screen.findByLabelText(
      copy.profile.email,
    )) as HTMLInputElement;
    expect(email.value).toBe(SAMPLE_USER.email);
    expect(email.readOnly).toBe(true);
  });

  it('guarda el nombre sin espacios de sobra', async () => {
    const updateProfile = vi.fn(async () => SAMPLE_USER);
    const { service } = fakeAuthService({
      initialUser: SAMPLE_USER,
      service: { updateProfile },
    });
    renderProfile(service);

    const input = (await screen.findByLabelText(
      copy.profile.displayName,
    )) as HTMLInputElement;
    /**
     * Esperar a que el formulario este HIDRATADO antes de escribir.
     *
     * `ProfilePage` rellena los campos desde `user` en un efecto que corre una
     * vez por usuario. Si el test escribe antes de que ese efecto se haya
     * aplicado, el efecto llega despues y pisa lo tecleado con el valor
     * guardado ("Ana"), y el `save` manda el nombre viejo.
     *
     * Eso es lo que hacia intermitente a esta prueba: dependia del orden de
     * flush de React bajo carga. Esperar al valor inicial quita la carrera sin
     * relajar la comprobacion.
     */
    await waitFor(() => expect(input.value).toBe(SAMPLE_USER.displayName));

    fireEvent.change(input, { target: { value: '  Ana R  ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));

    await waitFor(
      () => expect(updateProfile).toHaveBeenCalledWith({ displayName: 'Ana R', bio: '' }),
      { timeout: 5_000 },
    );
    expect(await screen.findByText(copy.profile.saved)).toBeTruthy();
  });

  it('guarda la descripcion del perfil', async () => {
    const updateProfile = vi.fn(async () => SAMPLE_USER);
    const { service } = fakeAuthService({
      initialUser: SAMPLE_USER,
      service: { updateProfile },
    });
    renderProfile(service);

    const bio = (await screen.findByLabelText(copy.profile.bio)) as HTMLTextAreaElement;
    // Misma carrera que en el nombre: esperar a que el formulario este hidratado.
    await waitFor(() => expect(bio.value).toBe(''));
    fireEvent.change(bio, {
      target: { value: 'Main Ashe desde 2021' },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.profile.save }));

    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith({
        displayName: SAMPLE_USER.displayName,
        bio: 'Main Ashe desde 2021',
      }),
    );
  });

  it('rechaza avatares que no son imagen', async () => {
    const uploadAvatar = vi.fn(async () => 'https://cdn.ejemplo.cl/a.webp');
    const { service } = fakeAuthService({
      initialUser: SAMPLE_USER,
      service: { uploadAvatar },
    });
    renderProfile(service);

    const input = (await screen.findByLabelText(
      copy.profile.avatar,
    )) as HTMLInputElement;
    const file = new File(['texto'], 'notas.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(
      await screen.findByText(copy.auth.errors['avatar-type']),
    ).toBeTruthy();
    expect(uploadAvatar).not.toHaveBeenCalled();
  });

  it('cerrar sesion vuelve al hub', async () => {
    renderProfile();

    fireEvent.click(
      await screen.findByRole('button', { name: copy.profile.signOut }),
    );

    await waitFor(() => expect(screen.getByText('hub')).toBeTruthy());
  });
});
