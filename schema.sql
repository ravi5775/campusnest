-- Optional: the app creates these automatically on first start.
-- Run manually if you prefer:  mysql -u root -p < schema.sql

CREATE DATABASE IF NOT EXISTS student_portal CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE student_portal;

CREATE TABLE IF NOT EXISTS users (
  id              CHAR(36)     NOT NULL PRIMARY KEY,
  name            VARCHAR(80)  NOT NULL,
  email           VARCHAR(120) NOT NULL UNIQUE,
  password_hash   VARCHAR(100) NOT NULL,
  active          TINYINT(1)   NOT NULL DEFAULT 0,
  activation_hash CHAR(64)     NULL,
  activation_exp  BIGINT       NULL,
  reset_hash      CHAR(64)     NULL,
  reset_exp       BIGINT       NULL,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_activation (activation_hash),
  INDEX idx_reset (reset_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS students (
  id           INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id      CHAR(36)     NOT NULL,
  student_id   VARCHAR(20)  NOT NULL UNIQUE,
  name         VARCHAR(80)  NOT NULL,
  gender       VARCHAR(20)  NOT NULL DEFAULT '',
  dob          DATE         NOT NULL,
  address      VARCHAR(300) NOT NULL,
  degree       VARCHAR(30)  NOT NULL,
  group_name   VARCHAR(40)  NOT NULL,
  father_name  VARCHAR(80)  NOT NULL,
  contact      VARCHAR(15)  NOT NULL,
  languages    VARCHAR(255) NOT NULL,
  submitted_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_students_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
