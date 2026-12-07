package db

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/crypto/bcrypt"
	_ "modernc.org/sqlite"
)

func Init(dbPath string) (*sql.DB, error) {
	if dir := filepath.Dir(dbPath); dir != "" && dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, fmt.Errorf("create db dir: %w", err)
		}
	}

	dsn := fmt.Sprintf("file:%s?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(ON)", dbPath)
	conn, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	conn.SetMaxOpenConns(1)

	if err := migrate(conn); err != nil {
		_ = conn.Close()
		return nil, err
	}

	if err := seedDefaultAdmin(conn); err != nil {
		_ = conn.Close()
		return nil, err
	}

	return conn, nil
}

func migrate(conn *sql.DB) error {
	schema := `
CREATE TABLE IF NOT EXISTS users (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	username TEXT NOT NULL UNIQUE,
	display_name TEXT NOT NULL,
	password_hash TEXT NOT NULL,
	role TEXT NOT NULL DEFAULT 'user',
	department TEXT NOT NULL DEFAULT '',
	active INTEGER NOT NULL DEFAULT 1,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS issues (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	issue_no TEXT NOT NULL UNIQUE,
	title TEXT NOT NULL,
	occurred_date TEXT NOT NULL,
	source TEXT NOT NULL,
	component_name TEXT NOT NULL,
	component_supplier TEXT NOT NULL,
	component_pn TEXT NOT NULL,
	defect_symptom TEXT NOT NULL,
	component_defect_rate TEXT NOT NULL,
	component_batch TEXT NOT NULL,
	severity TEXT NOT NULL,
	original_mpn TEXT NOT NULL DEFAULT '',
	server_vendor TEXT NOT NULL,
	project_name TEXT NOT NULL,
	work_order_no TEXT NOT NULL DEFAULT '',
	system_defect_rate TEXT NOT NULL,
	package_name TEXT NOT NULL,
	server_sn TEXT NOT NULL DEFAULT '',
	fault_code TEXT NOT NULL DEFAULT '',
	root_cause TEXT NOT NULL DEFAULT '',
	short_term_action TEXT NOT NULL,
	long_term_action TEXT NOT NULL,
	responsibility TEXT NOT NULL DEFAULT '',
	report_8d TEXT NOT NULL,
	due_date TEXT NOT NULL DEFAULT '',
	impact_delivery TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT '处理中',
	created_by INTEGER NOT NULL DEFAULT 0,
	created_by_name TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_issues_occurred_date ON issues(occurred_date);
CREATE INDEX IF NOT EXISTS idx_issues_source ON issues(source);
CREATE INDEX IF NOT EXISTS idx_issues_severity ON issues(severity);
CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(status);

CREATE TABLE IF NOT EXISTS system_settings (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_targets (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL,
	url TEXT NOT NULL,
	signing_secret TEXT NOT NULL DEFAULT '',
	auth_token TEXT NOT NULL DEFAULT '',
	public_base_url TEXT NOT NULL DEFAULT '',
	timeout_sec INTEGER NOT NULL DEFAULT 15,
	enabled INTEGER NOT NULL DEFAULT 1,
	is_default INTEGER NOT NULL DEFAULT 0,
	description TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_batches (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	delivery_id TEXT NOT NULL,
	target_id INTEGER NOT NULL DEFAULT 0,
	target_name TEXT NOT NULL DEFAULT '',
	target_url TEXT NOT NULL DEFAULT '',
	event TEXT NOT NULL DEFAULT 'issue.batch_push',
	mode TEXT NOT NULL DEFAULT 'manual',
	selected_fields TEXT NOT NULL DEFAULT '[]',
	total_count INTEGER NOT NULL DEFAULT 0,
	success_count INTEGER NOT NULL DEFAULT 0,
	failed_count INTEGER NOT NULL DEFAULT 0,
	http_status INTEGER NOT NULL DEFAULT 0,
	duration_ms INTEGER NOT NULL DEFAULT 0,
	request_body TEXT NOT NULL DEFAULT '',
	response_body TEXT NOT NULL DEFAULT '',
	error_message TEXT NOT NULL DEFAULT '',
	pushed_by INTEGER NOT NULL DEFAULT 0,
	pushed_by_name TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_batches_created_at ON push_batches(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_batches_target_id ON push_batches(target_id);

CREATE TABLE IF NOT EXISTS push_batch_items (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	batch_id INTEGER NOT NULL,
	issue_id INTEGER NOT NULL,
	issue_no TEXT NOT NULL,
	status TEXT NOT NULL,
	external_id TEXT NOT NULL DEFAULT '',
	error_message TEXT NOT NULL DEFAULT '',
	issue_updated_at TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_batch_items_batch_id ON push_batch_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_push_batch_items_issue_id ON push_batch_items(issue_id);

CREATE TABLE IF NOT EXISTS user_page_views (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	page_key TEXT NOT NULL,
	visited_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_page_views_visited_at ON user_page_views(visited_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_page_views_user_visited_at ON user_page_views(user_id, visited_at DESC);`
	_, err := conn.Exec(schema)
	return err
}

func seedDefaultAdmin(conn *sql.DB) error {
	var existingHash string
	err := conn.QueryRow(`SELECT password_hash FROM users WHERE username = 'admin'`).Scan(&existingHash)
	if err == nil {
		// 若仍为旧版默认密码 admin123456，自动平滑升级为新默认密码 admin123
		if bcrypt.CompareHashAndPassword([]byte(existingHash), []byte("admin123456")) == nil {
			newHash, hashErr := bcrypt.GenerateFromPassword([]byte("admin123"), bcrypt.DefaultCost)
			if hashErr != nil {
				return hashErr
			}
			now := time.Now().Format("2006-01-02 15:04:05")
			_, err = conn.Exec(`UPDATE users SET password_hash = ?, updated_at = ? WHERE username = 'admin'`, string(newHash), now)
			return err
		}
		return nil
	}

	hash, err := bcrypt.GenerateFromPassword([]byte("admin123"), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	now := time.Now().Format("2006-01-02 15:04:05")
	_, err = conn.Exec(
		`INSERT INTO users (username, display_name, password_hash, role, department, active, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
		"admin", "系统管理员", string(hash), "admin", "质量管理中心", now, now,
	)
	return err
}
