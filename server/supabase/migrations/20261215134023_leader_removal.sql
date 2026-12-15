alter table public.users add column removed_at timestamptz, add column removed_by uuid references public.users(id), add constraint removed_inactive check (removed_at is null or not active);
create index users_removed_by on public.users(removed_by) where removed_by is not null;
create or replace function public.am_api(op text,p jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp set timezone='America/Sao_Paulo' as $$
declare
 me users%rowtype; tr transfers%rowtype; t uuid:=(p->>'id')::uuid; uid uuid:=(p->>'userId')::uuid;
 oid_ uuid:=(p->>'observation')::uuid; mid uuid; members uuid[]; person record; admin_ boolean;
 stamp timestamp:=localtimestamp; response jsonb; label text; old_ids uuid[]; tok text:=p->>'token';
begin
 if op='sweep' then
  for tr in update transfers set status='delayed' where status='pending' and final_date is null and not archived and initial_date+interval '20 days'<=stamp returning * loop
   perform am_event(tr.id,null,'Prazo vencido');
  end loop;
  delete from app_sessions where expires<=now();
  return '{}'::jsonb;
 end if;
 if op in ('login','credentials') then
  select * into me from users where username=p->>'username' and active for share;
  if not found then raise exception 'unauthorized'; end if;
  if op='credentials' then return jsonb_build_object('hash',me.password); end if;
  if me.password is distinct from p->>'verified' then raise exception 'unauthorized'; end if;
  insert into app_sessions values(tok,me.id,now()+interval '12 hours');
 else
  select u.* into me from users u join app_sessions s on u.id=s.user_id where s.token=tok and s.expires>now() and u.active;
  if not found then raise exception 'unauthorized'; end if;
 end if;
 admin_:=me.role in ('admin','leader');
 if op='removeUser' then
  if me.role<>'leader' or uid=me.id or me.password is distinct from p->>'verified' then raise exception 'forbidden'; end if;
  update users set active=false, removed_at=now(), removed_by=me.id
    where id=uid and role in ('admin','user') and removed_at is null;
  if not found then raise exception 'missing'; end if;
  delete from app_sessions where user_id=uid;
  return '{}';
 end if;
 if op in ('me','login') then return jsonb_build_object('username',me.username,'role',me.role,'id',me.id); end if;
 if op='logout' then delete from app_sessions where token=tok; return '{}'; end if;
 if op in ('users','saveUser') and not admin_ then raise exception 'forbidden'; end if;
 if op='users' then return coalesce((select jsonb_agg(jsonb_build_object('id',id,'username',username,'active',active,'role',role) order by username) from users where removed_at is null),'[]'); end if;
 if op in ('profile','saveUser') then
  if op='saveUser' and (p->>'role'='leader' or exists(select from users where id=uid and role='leader')) then raise exception 'forbidden'; end if;
  if op='profile' then
   if me.password is distinct from p->>'verified' then raise exception 'forbidden'; end if;
   uid:=me.id;
  end if;
  if uid is null then
   insert into users(username,password,role) values(p->>'username',p->>'hash',(p->>'role')::role);
  else
   if uid=me.id and op='saveUser' and (p->>'role'<>'admin' or not (p->>'active')::boolean) then raise exception 'forbidden'; end if;
   update users set username=p->>'username',password=coalesce(p->>'hash',password),
    role=coalesce((p->>'role')::role,role),active=coalesce((p->>'active')::boolean,active) where id=uid and removed_at is null and (op='profile' or role<>'leader');
   if not found then raise exception 'missing'; end if;
   delete from app_sessions where user_id=uid and token<>tok;
  end if;
  return '{}';
 end if;
 if op='notifications' then
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select n.id,n.content,n.created_at,un.is_viewed,n.transfer_id,trf.code,
 (not trf.archived and (admin_ or exists(select from transfer_users where transfer_id=n.transfer_id and user_id=me.id))) accessible
 from user_notifications un join notifications n on n.id=un.notification_id left join transfers trf on trf.id=n.transfer_id where un.user_id=me.id)x),'[]');
 end if;
 if op='read' then update user_notifications set is_viewed=true,viewed_at=stamp where user_id=me.id and not is_viewed and (p->>'note' is null or notification_id=(p->>'note')::uuid); return '{}'; end if;
 if op='dismiss' then delete from user_notifications where user_id=me.id and notification_id=(p->>'note')::uuid; return '{}'; end if;
 if op in ('list','detail') then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.updated desc),'[]') into response from (
   select r.id,r.name,r.seller,r.vehicle,r.code,r.plate,r.created_by,r.initial_date,r.initial_date+interval '20 days' term_date,r.final_date,r.status,r.previous_id,
   greatest(r.initial_date,r.final_date,(select max(created_at) from transfer_activity where transfer_id=r.id),
   (select max(greatest(initial_date,final_date)) from observations where transfer_id=r.id),
   (select max(created_at) from notifications where transfer_id=r.id)) updated,
   coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'username',u.username,'role',u.role) order by u.username) from transfer_users tu join users u on u.id=tu.user_id where tu.transfer_id=r.id),'[]') participants,
   (select left(content,85) from transfer_messages where transfer_id=r.id order by created_at desc limit 1) last_message,
   (select count(*) from message_receipts mr join user_notifications un using(notification_id) join transfer_messages m on m.id=mr.message_id where un.user_id=me.id and not un.is_viewed and m.transfer_id=r.id) unread
   from transfers r where not r.archived and (t is null or r.id=t)
   and (admin_ or exists(select from transfer_users where transfer_id=r.id and user_id=me.id))
   and (p->>'from' is null or r.initial_date>=(p->>'from')::date)
   and (p->>'to' is null or r.initial_date<(p->>'to')::date+1)
  ) x;
  if op='list' then return jsonb_build_object('rows',response,'now',stamp); end if;
  if jsonb_array_length(response)=0 then raise exception 'missing'; end if;
  return jsonb_build_object('item',response->0,'now',stamp,
   'messages',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('username',u.username) order by m.created_at,m.id) from transfer_messages m join users u on m.sender_id=u.id where m.transfer_id=t),'[]'),
   'events',coalesce((select jsonb_agg(to_jsonb(e)||jsonb_build_object('username',u.username) order by e.id) from transfer_activity e left join users u on e.actor=u.id where e.transfer_id=t),'[]'),
   'observations',coalesce((select jsonb_agg(o order by initial_date) from observations o where transfer_id=t and not archived),'[]'));
 end if;

 if op in ('create','edit','archive') and not admin_ then raise exception 'forbidden'; end if;
 if op<>'create' then
  select * into tr from transfers r where r.id=t and not archived and
   (admin_ or exists(select from transfer_users where transfer_id=r.id and user_id=me.id)) for update;
  if not found then raise exception 'missing'; end if;
 end if;
 if op in ('archive','complete','resolve','reopen','removeObservation') and me.password is distinct from p->>'verified' then raise exception 'forbidden'; end if;
 if op in ('create','edit') then
  select array_agg(distinct value::uuid) into members from jsonb_array_elements_text(p->'participants');
  if members is null or (select count(*) from users where active and id=any(members))<>cardinality(members) then raise exception 'participants'; end if;
  perform pg_advisory_xact_lock(hashtext(upper(p->>'code')));
  if exists(select from transfers where upper(code)=upper(p->>'code') and not archived and status<>'concluded' and id is distinct from t) and (op='create' or tr.code<>p->>'code') then raise exception 'duplicate'; end if;
  if op='create' then
   insert into transfers(name,plate,vehicle,seller,code,initial_date,term_date,created_by,previous_id)
   values(p->>'name',p->>'plate',p->>'vehicle',nullif(trim(p->>'seller'),''),p->>'code',stamp,stamp+interval '20 days',me.username,(p->>'previous')::uuid) returning id into t;
   insert into transfer_activity(transfer_id,actor,description) values(t,me.id,'Transferência criada');
  else
   update transfers set seller=case when p ? 'seller' then nullif(trim(p->>'seller'),'') else tr.seller end,name=p->>'name',plate=p->>'plate',vehicle=p->>'vehicle',code=p->>'code' where id=t;
   if (p ? 'seller' and tr.seller is distinct from nullif(trim(p->>'seller'),'')) or (tr.name,tr.plate,tr.vehicle,tr.code) is distinct from (p->>'name',p->>'plate',p->>'vehicle',p->>'code') then
    perform am_event(t,me.id,'Dados atualizados');
   end if;
  end if;
  select coalesce(array_agg(user_id),'{}') into old_ids from transfer_users where transfer_id=t;
  for person in select id,username from users where id=any(old_ids) and not id=any(members) loop
   perform am_event(t,me.id,person.username||' saiu da equipe');
   delete from transfer_users where user_id=person.id and transfer_id=t;
  end loop;
  for person in select id,username from users where id=any(members) and not id=any(old_ids) loop
   insert into transfer_users(user_id,transfer_id) values(person.id,t);
   perform am_event(t,me.id,person.username||' entrou na equipe',array[person.id]||old_ids);
  end loop;
 elsif op='message' then
  insert into transfer_messages(transfer_id,sender_id,content,created_at) values(t,me.id,p->>'content',clock_timestamp()::timestamp) returning id into mid;
  perform am_event(t,me.id,'Nova mensagem de '||me.username,null,mid);
 elsif op='seen' then
  update user_notifications un set is_viewed=true,viewed_at=stamp from message_receipts mr join transfer_messages m on m.id=mr.message_id
  where un.notification_id=mr.notification_id and user_id=me.id and not is_viewed and m.transfer_id=t and m.id in (select value::uuid from jsonb_array_elements_text(p->'seen'));
 elsif op='archive' then
  update transfers set archived=true where id=t;
  perform am_event(t,me.id,'Transferência arquivada');
 elsif op='complete' then
  if tr.status='concluded' or tr.final_date is not null then return jsonb_build_object('id',t); end if;
  if exists(select from observations where transfer_id=t and not archived and status<>'concluded') then raise exception 'open_observations'; end if;
  if tr.status='pending' and stamp>=tr.initial_date+interval '20 days' then perform am_event(t,null,'Prazo vencido'); end if;
  update transfers set status='concluded',final_date=stamp where id=t;
  perform am_event(t,me.id,'Transferência concluída');
 else
  if tr.status='concluded' then raise exception 'closed'; end if;
  if op='addObservation' then
   insert into observations(title,description,transfer_id,initial_date,term_date) values(p->>'title',p->>'description',t,stamp,(p->>'due')::timestamp);
   label:='Observação criada';
  else
   if not exists(select from observations where id=oid_ and transfer_id=t and not archived) then raise exception 'missing'; end if;
   case op
    when 'resolve' then update observations set status='concluded',final_date=stamp where id=oid_; label:='Observação concluída';
    when 'reopen' then update observations set status='pending',final_date=null where id=oid_; label:='Observação reaberta';
    when 'removeObservation' then update observations set archived=true where id=oid_; label:='Observação arquivada';
    when 'editObservation' then update observations set title=p->>'title',description=p->>'description',term_date=(p->>'due')::timestamp where id=oid_; label:='Observação atualizada';
    else raise exception 'missing';
   end case;
  end if;
  perform am_event(t,me.id,label);
 end if;
 return jsonb_build_object('id',t);
end $$;
revoke all on function public.am_event(uuid,uuid,text,uuid[],uuid), public.am_api(text,jsonb) from public,anon,authenticated;
grant execute on function public.am_event(uuid,uuid,text,uuid[],uuid), public.am_api(text,jsonb) to service_role;
notify pgrst,'reload schema';


