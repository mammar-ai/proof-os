-- ============================================================================
-- AUTO-CREATE public.users + public.user_settings ON SIGNUP
-- ============================================================================
-- Standard Supabase pattern: a trigger on auth.users guarantees the profile
-- row exists no matter how the user authenticates (magic link today, OAuth
-- later) — application code never has to remember to call a "bootstrap"
-- endpoint. SECURITY DEFINER is required because the trigger fires as part
-- of an insert into auth.users (a different role) and must be able to write
-- into public.users/user_settings despite RLS.
--
-- A trigger has no HTTP context, so it cannot know the browser's timezone.
-- timezone stays at its column default ('UTC') here; the client PATCHes the
-- real value in immediately after login (see updateTimezone server action).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email)
  VALUES (new.id, new.email);

  INSERT INTO public.user_settings (user_id)
  VALUES (new.id);

  RETURN new;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
