-- Run only after retiring the original publishable-key service.
begin;
revoke all on users,transfers,observations,transfer_users,notifications,user_notifications from public,anon,authenticated;
commit;
