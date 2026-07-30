# Auth0 Action: restrict sign-up to allowed email domains

**Manual step, not deployed by this repo.** testsaurus has no local signup form — accounts are created via Auth0's hosted Universal Login, and this repository has no `auth0-deploy-cli`/Terraform config to manage the Auth0 tenant as code. Whoever administers the Auth0 tenant must paste the Action below into the dashboard by hand.

This complements, but does not replace, the app-level check in `UsersService.syncUser()` (`backend/src/users/users.service.ts`, driven by the `ALLOWED_SIGNUP_EMAIL_DOMAINS` env var — see [`modules/users.md`](modules/users.md)). That check only runs after Auth0 has already created the identity, so it can keep a disallowed-domain account out of testsaurus but can't stop the Auth0 signup itself. This Action blocks it at the source.

## Setup

1. Auth0 Dashboard → **Actions** → **Library** → **Build Custom**.
2. Trigger: **Pre User Registration**.
3. Paste the code below, updating `allowedDomains` to match the backend's `ALLOWED_SIGNUP_EMAIL_DOMAINS` value.
4. Deploy the Action, then add it to the **Pre User Registration** flow (Actions → Flows → Pre User Registration).

```js
exports.onExecutePreUserRegistration = async (event, api) => {
  const allowedDomains = ['ninjavan.co', 'ninjavan.dev'];

  const domain = event.user.email?.split('@')[1]?.toLowerCase();
  if (!domain || !allowedDomains.includes(domain)) {
    api.access.deny('domain_not_allowed', 'Sign-up is restricted to approved company email domains.');
  }
};
```

## Keeping the two checks in sync

Update both whenever the allowed domain list changes:
- Auth0 Action's `allowedDomains` array (dashboard).
- Backend's `ALLOWED_SIGNUP_EMAIL_DOMAINS` env var (deploy config).

They're allowed to diverge temporarily without breaking anything — the backend check is defense-in-depth and will still reject a domain the Auth0 Action missed.
