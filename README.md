# ANCHOR Speaker Studio | Phase 1

## Try the guest pilot

Open the deployment, type a nickname and choose **Start practice**. This takes you to Rehearse. Select **Record audio**, allow the microphone, speak and click **Finish**. Listen back, download a copy if needed, and choose **End practice**. The camera is disabled. Guest names, recordings and notes stay in the tab. Downloads remain on the device. A nickname is unverified and cannot open a staff profile or submit work. No OpenAI account is needed.

## Enable staff sign-in

1. Use a new, empty [Supabase project](https://supabase.com/dashboard). Agree on a region and the exact staff domains with your organisation first. This project changes who can register, so never apply it to a shared login database.
2. Choose **SQL Editor → New query**. Paste the contents of [01-login.sql](supabase/01-login.sql) and select **Run** once. It creates the profile table, access rules and registration checks. Until domains are added, nobody can register.
3. Open another query. Replace both example domains below with approved lowercase domains. Use one row per domain, without @. Delete the second row and its preceding comma if unnecessary. Subdomains need their own rows. Never add a public mail provider just to test.

```sql
insert into anchor_private.allowed_domains(domain)
values ('staff.example.org'), ('college.example.org')
on conflict do nothing;
```

4. Under **Authentication → Providers**, enable Email, email confirmation and new signups. Keep anonymous, phone and social logins off. Keep the Data API enabled for public only. Do not expose anchor_private. Under **URL Configuration**, set Site URL to the exact HTTPS address being tested, without a trailing slash. Do not use a wildcard or an untrusted host. For a protected Vercel preview, the recipient needs access to the preview too. Use a stable test address for email testing.
5. Under **Authentication → Email templates**, set the link in BOTH **Confirm signup** and **Magic Link** to the following HTML. The hash stays in the URL fragment until the page clears it. A person must click Confirm sign-in to consume the link.

```html
<a href="{{ .SiteURL }}/#token_hash={{ .TokenHash }}">Sign in to ANCHOR</a>
```

6. The default Supabase sender is restricted to approved project team addresses. For staff testing use an approved SMTP provider under **Authentication → SMTP Settings**. Enter sender address and name, host, port, username and password there. Turn off link tracking. Check that your provider's limits suit the test. Never invite learners as Supabase project administrators to work around mail limits.
7. Under Supabase project settings copy the project URL and the publishable key. In **Vercel → anchor-speaker-studio → Settings → Environment Variables**, set the following for **Preview** on the development branch only. Redeploy that branch after saving.

| Vercel variable | Value |
|---|---|
| SUPABASE_URL | Project URL like https://projectref.supabase.co |
| SUPABASE_PUBLISHABLE_KEY | The key beginning with sb_publishable_ |

Supabase custom environment variables required — none. Site URL, email templates, SMTP and domain rows are dashboard or SQL settings. No database password, service role key, OpenAI key or client-side environment variables are needed. Leave both Vercel variables unset for guest-only use. No SMTP secrets belong in GitHub.

8. Open **Staff sign-in and reviewer access** and request a link for the intended first admin. Check the inbox, click the link, then click **Confirm sign-in**. The first account starts as a learner. Use **Resume staff session** after a reload. Sessions last at most one hour. Download work before leaving or expiry. An expired session needs a fresh link.
9. Only the database owner should perform this one-time bootstrap in the SQL Editor. Replace the example with the exact email of the verified first administrator. Check that exactly one row is returned. Never commit real addresses to this repository.

```sql
update public.profiles p set role='admin'
from auth.users u
where p.id=u.id and u.email_confirmed_at is not null
and p.email='first.admin@staff.example.org' and public.anchor_allowed(p.email)
and not exists(select 1 from public.profiles where role='admin')
returning p.id, p.role;
```

10. Reload and resume the admin session. Once reviewers have signed in as learners, open **Trainer → Staff profiles** and choose Reviewer for each. Admins can change other accounts only. Full name and team are initially blank. A database owner can populate them in the table editor. Profiles and roles are shared. Practice data remains local until Phase 2. The previous anonymous history key is preserved for the future import step.

## Test checklist

- [ ] Without any settings, open guest mode, record, play back and save a copy. Reload and check there is no guest history. Test another name. Check microphone only and no camera prompt.
- [ ] In guest mode check that Trainer is absent. Verify no name or recording is sent to the server. When Supabase is missing, staff login should report setup pending.
- [ ] With Supabase configured, try a prohibited domain, a lookalike suffix and an unapproved subdomain. Expect rejection and no email. Try uppercase letters in an approved address. Check that the first link and subsequent links both work.
- [ ] Reuse a consumed link and try an expired link. Both should fail. Sign out, then try resuming. Confirm access is denied.
- [ ] Use three separate browser profiles with approved test addresses. Confirm the learner sees only their identity. Reviewer can read the staff list but cannot edit roles. Admin can change another role but cannot edit their own. Demote the reviewer and check access is removed after reload.
- [ ] With those three sessions active, run [02-verify.sql](supabase/02-verify.sql) in SQL Editor. It simulates the three signed-in roles, checks RLS, and rolls back test edits. Expect a passed result. If a query fails, roll back before continuing.
- [ ] Verify all six ANCHOR steps, games, notes, local history and peer review. Guest history is temporary. Staff summary history stays specific to the user in the same browser. Use separate OS profiles on shared devices.
- [ ] Stop for Phase 1 sign-off. No attempts table, storage bucket, remote AI, certificate or manager submission flow exists yet.

Developers can run `node --test tests/access.test.js` using Node 22+. The tests simulate Supabase. They cannot verify real email delivery or Postgres policies.

[Supabase magic links](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp) · [Row security](https://supabase.com/docs/guides/database/postgres/row-level-security)
