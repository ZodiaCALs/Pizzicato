-- Meetings are a fifth function and a fourth kind of request. Postgres can use
-- new values only once this file is done, so the rest is in the next one.
alter type public.app_feature add value 'meetings';
alter type public.request_kind add value 'meeting';
