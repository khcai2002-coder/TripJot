begin;

-- Captions belong to individual photos and inherit the original 0005
-- membership, ownership and confirmed-day policies. Existing rows stay blank.
alter table public.photos add column if not exists caption text
  constraint photos_caption_length check (
    caption is null or (char_length(caption) between 1 and 80 and caption ~ '[^[:space:]]')
  );
grant insert (caption) on public.photos to authenticated;

commit;
