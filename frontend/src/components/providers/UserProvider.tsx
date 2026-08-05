'use client';

import { useEffect } from 'react';
import { usersApi } from '@/lib/api/users';
import { capabilitiesApi } from '@/lib/api/capabilities';
import { setAccessToken } from '@/lib/api/client';
import { useAppStore } from '@/store';

interface UserProviderProps {
  accessToken: string;
  email: string;
  name: string;
  picture?: string;
}

export default function UserProvider({ accessToken, email, name, picture }: UserProviderProps) {
  const { setCurrentUser, setSemanticSearchEnabled } = useAppStore();

  useEffect(() => {
    // Set the token immediately so all API calls (including sync) carry the Bearer header
    setAccessToken(accessToken);

    usersApi.sync({ email, name, picture })
      .then((res) => {
        setCurrentUser(res.data); // also sets userReady: true
      })
      .catch((error) => {
        console.error('Failed to sync current user', error);
        setCurrentUser(null); // settle userReady so the app can continue rendering
      });

    // Probed once per session. A failure settles to "off" rather than leaving
    // the flag null, so AI controls resolve to disabled instead of hanging in
    // an indeterminate state.
    capabilitiesApi.get()
      .then((res) => setSemanticSearchEnabled(res.data.semanticSearch))
      .catch(() => setSemanticSearchEnabled(false));
  }, [accessToken, email, name, picture, setCurrentUser, setSemanticSearchEnabled]);

  return null;
}
