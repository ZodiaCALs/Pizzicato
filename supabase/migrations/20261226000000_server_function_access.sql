-- New Supabase projects no longer open the tables to the secret key by themselves; older ones did.
-- The server function admin-accounts needs that access: it reads profiles and writes the audit log.
-- The secret key never leaves the server. The app only has the publishable key, and what that one
-- may do stays as it was.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
