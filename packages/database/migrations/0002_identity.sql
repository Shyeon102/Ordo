-- Preserve the PoC model names and enforce the credential identity convention.
CREATE UNIQUE INDEX ux_login_nocase ON user(username COLLATE NOCASE);
CREATE UNIQUE INDEX ux_credential ON account(userId) WHERE providerId='credential';

CREATE TRIGGER credential_insert BEFORE INSERT ON account
WHEN NEW.providerId='credential' AND (NEW.accountId<>NEW.userId OR NEW.password IS NULL
  OR NOT EXISTS (SELECT 1 FROM user WHERE id=NEW.userId AND username IS NOT NULL))
BEGIN SELECT RAISE(ABORT,'invalid_credential'); END;

CREATE TRIGGER credential_update BEFORE UPDATE ON account
WHEN NEW.userId<>OLD.userId OR NEW.providerId<>OLD.providerId OR
  (NEW.providerId='credential' AND (NEW.accountId<>NEW.userId OR NEW.password IS NULL))
BEGIN SELECT RAISE(ABORT,'invalid_credential'); END;

CREATE TRIGGER login_required BEFORE UPDATE OF username ON user
WHEN NEW.username IS NULL AND EXISTS (SELECT 1 FROM account WHERE userId=NEW.id AND providerId='credential')
BEGIN SELECT RAISE(ABORT,'missing_username'); END;

CREATE TRIGGER account_link BEFORE UPDATE ON users
WHEN NEW.organization_id<>OLD.organization_id
  OR (OLD.auth_user_id IS NOT NULL AND NEW.auth_user_id IS NOT OLD.auth_user_id)
  OR (NEW.status='ACTIVE' AND EXISTS (
    SELECT 1 FROM employee_profiles WHERE user_id=NEW.id AND employment_status='TERMINATED'))
BEGIN SELECT RAISE(ABORT,'invalid_account_link'); END;

CREATE TRIGGER activate_invitation BEFORE UPDATE OF status ON users
WHEN OLD.status='INVITED' AND NEW.status='ACTIVE' AND NOT EXISTS (
  SELECT 1 FROM invitation i JOIN account a ON a.userId=i.usedById
  JOIN users issuer ON issuer.auth_user_id=i.invitedById
  WHERE i.id=OLD.invitation_id AND i.id=NEW.invitation_id AND i.usedAt<i.expiresAt
    AND i.usedById=NEW.auth_user_id AND a.providerId='credential'
    AND issuer.organization_id=OLD.organization_id AND issuer.status='ACTIVE')
BEGIN SELECT RAISE(ABORT,'invalid_activation'); END;

CREATE TRIGGER employee_termination AFTER UPDATE OF employment_status ON employee_profiles
WHEN NEW.employment_status='TERMINATED'
BEGIN
  UPDATE users SET status='TERMINATED',updated_at=NEW.updated_at WHERE id=NEW.user_id;
END;

CREATE TRIGGER account_disabled AFTER UPDATE OF status ON users
WHEN NEW.status<>'ACTIVE'
BEGIN
  DELETE FROM session WHERE userId=OLD.auth_user_id;
  DELETE FROM verification WHERE value=OLD.auth_user_id AND identifier LIKE 'admin-reset:%';
  UPDATE invitation SET expiresAt=min(expiresAt,NEW.updated_at)
    WHERE id=OLD.invitation_id AND usedAt IS NULL;
END;

CREATE TRIGGER login_ban AFTER UPDATE OF banned,banExpires ON user
WHEN OLD.banned IS NOT NEW.banned OR OLD.banExpires IS NOT NEW.banExpires
BEGIN
  DELETE FROM session WHERE userId=NEW.id;
  UPDATE organization_write_versions SET version=version+1
    WHERE organization_id=(SELECT organization_id FROM users WHERE auth_user_id=NEW.id);
END;

CREATE TRIGGER session_active BEFORE INSERT ON session
WHEN NOT EXISTS (
  SELECT 1 FROM users u JOIN user a ON a.id=u.auth_user_id
  JOIN organizations o ON o.id=u.organization_id
  WHERE a.id=NEW.userId AND a.banned=0 AND u.status='ACTIVE' AND o.status='ACTIVE')
BEGIN SELECT RAISE(ABORT,'inactive_account'); END;

CREATE TRIGGER session_owner BEFORE UPDATE OF userId ON session
WHEN NEW.userId<>OLD.userId
BEGIN SELECT RAISE(ABORT,'session_owner'); END;

-- Assertions exist only for the duration of the INSERT statement.
CREATE TRIGGER consume_assertion AFTER INSERT ON transaction_assertions
BEGIN DELETE FROM transaction_assertions WHERE id=NEW.id; END;
