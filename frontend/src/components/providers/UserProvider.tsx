'use client';

import { useEffect } from 'react';
import { usersApi } from '@/lib/api/users';
import { setAccessToken } from '@/lib/api/client';
import { useAppStore } from '@/store';

interface UserProviderProps {
  accessToken: string;
  email: string;
  name: string;
  picture?: string;
}

export default function UserProvider({ accessToken, email, name, picture }: UserProviderProps) {
  const { setCurrentUser } = useAppStore();

  useEffect(() => {
    // Set the token immediately so all API calls (including sync) carry the Bearer header
    setAccessToken(accessToken);

    usersApi.sync({ email, name, picture }).then((res) => {
      setCurrentUser(res.data); // also sets userReady: true
    });
  }, [accessToken, email, name, picture, setCurrentUser]);

  return null;
}
