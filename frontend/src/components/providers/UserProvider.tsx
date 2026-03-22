'use client';

import { useEffect } from 'react';
import { usersApi } from '@/lib/api/users';
import { setUserSub } from '@/lib/api/client';
import { useAppStore } from '@/store';

interface UserProviderProps {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export default function UserProvider({ sub, email, name, picture }: UserProviderProps) {
  const { setCurrentUser } = useAppStore();

  useEffect(() => {
    // Set the sub immediately so API calls made during sync also carry the header
    setUserSub(sub);

    usersApi.sync({ sub, email, name, picture }).then((res) => {
      setCurrentUser(res.data); // also sets userReady: true
    });
  }, [sub, email, name, picture, setCurrentUser]);

  return null;
}
