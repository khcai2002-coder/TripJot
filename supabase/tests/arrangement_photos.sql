-- Run in a disposable local database after migrations 0001 through 0011.
begin;
create function pg_temp.check_attachment(ok boolean, label text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Failed: %', label; end if;
end $$;
create function pg_temp.attachment_error(statement text, expected text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected SQLSTATE %: %', expected, statement;
exception when others then
  if sqlstate <> expected then raise; end if;
end $$;

insert into auth.users (id) values
 ('11000000-0000-4000-8000-000000000001'),('11000000-0000-4000-8000-000000000002'),
 ('11000000-0000-4000-8000-000000000003');
insert into public.groups (id,title,invite_code) values
 ('21000000-0000-4000-8000-000000000001','Attachment group',repeat('c',32)),
 ('21000000-0000-4000-8000-000000000002','Other group',repeat('d',32));
insert into public.members (id,group_id,user_id,display_name) values
 ('31000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-000000000001','Ming'),
 ('31000000-0000-4000-8000-000000000002','21000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-000000000002','Jia'),
 ('31000000-0000-4000-8000-000000000003','21000000-0000-4000-8000-000000000002','11000000-0000-4000-8000-000000000003','Lin');
insert into public.proposals (id,group_id,member_id,destination,country_code,start_date,end_date) values
 ('41000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001','Porto','PT','2030-01-01','2030-01-03');
update public.groups set status='confirmed', confirmed_proposal_id='41000000-0000-4000-8000-000000000001', confirmed_at=now()
 where id='21000000-0000-4000-8000-000000000001';

select pg_temp.check_attachment((select not public and file_size_limit = 20971520
  from storage.buckets where id = 'arrangement-photos'), 'private capped bucket');
-- Broad permissive policy must not override the feature's restrictive privacy guards.
create policy test_attachment_other_policy on storage.objects for all to public using (true) with check (true);

set local role authenticated;
set local request.jwt.claim.sub = '11000000-0000-4000-8000-000000000001';
do $$
declare
  trip constant uuid := '21000000-0000-4000-8000-000000000001';
  prefix constant text := '21000000-0000-4000-8000-000000000001/31000000-0000-4000-8000-000000000001/';
  peer_prefix constant text := '21000000-0000-4000-8000-000000000001/31000000-0000-4000-8000-000000000002/';
  photo constant uuid := '51000000-0000-4000-8000-000000000001';
  pending_photo constant uuid := '51000000-0000-4000-8000-000000000002';
  gif_meta constant jsonb := '{"size":1840890,"mimetype":"image/gif"}';
  rejected_photo constant uuid := '51000000-0000-4000-8000-000000000003';
  temporary_photo constant uuid := '51000000-0000-4000-8000-000000000004';
  bucket constant text := 'arrangement-photos';
  file_meta constant jsonb := '{"size":154890,"mimetype":"image/jpeg"}';
  entry constant jsonb := '{"title":"Reference stop","type":"place","arrangement":true,"simple_proposal":true,"day_date":"2030-01-02"}';
  vote_entry constant jsonb := entry || '{"as_proposal":true}'::jsonb;
  attach jsonb := jsonb_build_array(jsonb_build_object('id', photo, 'extension', 'jpg', 'width', 480, 'height', 640));
  pending_attach jsonb := jsonb_build_array(jsonb_build_object('id', pending_photo, 'extension', 'gif', 'width', 3840, 'height', 2160));
  reject_attach jsonb := jsonb_set(attach,'{0,id}',to_jsonb(rejected_photo));
  item uuid;
  proposal uuid;
  rejected uuid;
  rows jsonb;
begin
  perform pg_temp.attachment_error(format('insert into storage.objects(bucket_id,name) values (%L,%L)',bucket, peer_prefix || photo || '.jpg'), '42501');
  insert into storage.objects(bucket_id,name,metadata) values
    (bucket,prefix || photo || '.jpg',file_meta), (bucket,prefix || pending_photo || '.gif',gif_meta),
    (bucket,prefix || rejected_photo || '.jpg',file_meta), (bucket,prefix || temporary_photo || '.jpg',file_meta);
  perform pg_temp.check_attachment((select count(*) from storage.objects where bucket_id=bucket) = 4, 'uploader can read own staged objects');
  perform set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000002',true);
  perform pg_temp.check_attachment(not exists(select 1 from storage.objects where bucket_id=bucket), 'peer cannot sign a staged object');
  perform set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000001',true);
  perform pg_temp.attachment_error(format('select public.discussion_add_with_photos(%L,%L,%L)',trip,entry,attach || attach || attach || attach || attach || attach),'22023');
  perform pg_temp.attachment_error(format('select public.discussion_add_with_photos(%L,%L,%L)',trip,entry,jsonb_set(attach,'{0,width}','12001')),'22023');
  perform pg_temp.attachment_error(format('select public.discussion_add_with_photos(%L,%L,%L)',trip,entry,jsonb_set(attach,'{0,extension}','"webp"')),'22023');
  perform pg_temp.attachment_error(format('select public.discussion_add_with_photos(%L,%L,%L)',trip,entry,attach || attach),'23505');
  perform pg_temp.check_attachment(not exists(select 1 from public.items where group_id=trip), 'invalid photo list rolls back arrangement');
  item := public.discussion_add_with_photos(trip,entry,attach);
  proposal := public.discussion_add_with_photos(trip,vote_entry,pending_attach);
  rejected := public.discussion_add_with_photos(trip,vote_entry,reject_attach);
  rows := public.read_arrangement_photos(trip);
  perform pg_temp.check_attachment(jsonb_array_length(rows)=3 and exists (select 1 from jsonb_array_elements(rows) x where x->>'item_id'=item::text and x->>'id'=photo::text), 'direct photo attaches to item');
  perform pg_temp.check_attachment(exists(select 1 from jsonb_array_elements(rows) x where x->>'proposal_id'=proposal::text and x->>'item_id' is null and x->>'width'='3840'), 'pending proposal does not attach to timeline');
  delete from storage.objects where bucket_id=bucket and name=prefix || photo || '.jpg';
  perform pg_temp.check_attachment(exists (select 1 from storage.objects where bucket_id=bucket and name=prefix||photo||'.jpg'), 'client cannot remove a published object');
  delete from storage.objects where bucket_id=bucket and name=prefix || temporary_photo || '.jpg';
  perform pg_temp.check_attachment(not exists(select 1 from storage.objects where bucket_id=bucket and name=prefix||temporary_photo||'.jpg'), 'uploader can remove staged object');

  perform set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000002',true);
  perform pg_temp.check_attachment((select count(*) from storage.objects where bucket_id=bucket) = 3, 'peer can sign only attached objects');
  perform public.discussion_vote(trip,proposal,'adopt');
  perform public.discussion_vote(trip,rejected,'reject');
  perform set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000001',true);
  perform public.discussion_vote(trip,proposal,'adopt');
  rows := public.read_arrangement_photos(trip);
  perform pg_temp.check_attachment(exists(select 1 from jsonb_array_elements(rows) x join public.items i on i.id=(x->>'item_id')::uuid where x->>'proposal_id'=proposal::text and i.source_proposal_id=proposal), 'adopted photo resolves to adopted item through proposal');
  perform pg_temp.check_attachment(exists(select 1 from jsonb_array_elements(rows) x where x->>'proposal_id'=rejected::text and x->>'item_id' is null), 'rejected proposal is not on timeline');

  perform set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000003',true);
  perform pg_temp.check_attachment(not exists(select 1 from storage.objects where bucket_id=bucket), 'outsider cannot sign or list');
  perform pg_temp.attachment_error(format('select public.read_arrangement_photos(%L)',trip),'42501');
  perform pg_temp.attachment_error(format('select public.discussion_add_with_photos(%L,%L,%L)',trip,entry,attach),'42501');
  perform pg_temp.attachment_error(format('insert into storage.objects(bucket_id,name) values (%L,%L)',bucket,prefix || temporary_photo || '.jpg'),'42501');
end $$;
rollback;
