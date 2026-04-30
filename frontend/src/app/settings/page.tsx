import { auth0 } from '@/lib/auth0';
import DarkModeToggle from '@/components/ui/DarkModeToggle';
import JiraSettingsForm from '@/components/settings/JiraSettingsForm';
import ConfluenceSettingsForm from '@/components/settings/ConfluenceSettingsForm';
import CucumberSettingsForm from '@/components/settings/CucumberSettingsForm';
import ApiKeysSettingsForm from '@/components/settings/ApiKeysSettingsForm';

export default async function SettingsPage() {
  const session = await auth0.getSession();
  const user = session?.user;

  return (
    <div className="p-6 max-w-2xl mx-auto flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Settings</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Manage your account and preferences</p>
      </div>

      {/* Profile section */}
      <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6 flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wider">Profile</h2>
        {user ? (
          <div className="flex items-center gap-4">
            {user.picture && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.picture} alt={user.name ?? ''} className="w-14 h-14 rounded-full" />
            )}
            <div>
              <p className="font-medium text-gray-900 dark:text-gray-100">{user.name}</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{user.email}</p>
              {user.email_verified && (
                <span className="inline-flex items-center gap-1 text-xs text-green-600 mt-1">
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                  Email verified
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-400 dark:text-gray-500">Not logged in</p>
        )}
      </section>

      {/* Appearance */}
      <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6 flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wider">Appearance</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Dark mode</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Switch between light and dark theme</p>
          </div>
          <DarkModeToggle />
        </div>
      </section>

      {/* Integrations */}
      <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6 flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wider">Integrations</h2>
        <JiraSettingsForm />
        <hr className="border-gray-200 dark:border-gray-700" />
        <ConfluenceSettingsForm />
        <hr className="border-gray-200 dark:border-gray-700" />
        <CucumberSettingsForm />
      </section>

      {/* API Keys */}
      <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6 flex flex-col gap-4">
        <ApiKeysSettingsForm />
      </section>
    </div>
  );
}
