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

CREATE TABLE IF NOT EXISTS inspections (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	oxm TEXT NOT NULL DEFAULT '畅快算',
	inspection_location TEXT NOT NULL,
	inspection_date TEXT NOT NULL,
	material_category TEXT NOT NULL,
	material_supplier TEXT NOT NULL,
	mpn TEXT NOT NULL,
	lot_no TEXT NOT NULL DEFAULT '',
	date_code TEXT NOT NULL DEFAULT '',
	incoming_qty INTEGER NOT NULL,
	sample_qty INTEGER NOT NULL,
	arrival_date TEXT NOT NULL,
	inspection_result TEXT NOT NULL,
	defect_type TEXT NOT NULL DEFAULT '',
	escalate_mrb TEXT NOT NULL DEFAULT 'N',
	mrb_start_time TEXT NOT NULL DEFAULT '',
	mrb_end_time TEXT NOT NULL DEFAULT '',
	created_by INTEGER NOT NULL DEFAULT 0,
	created_by_name TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inspections_inspection_date ON inspections(inspection_date);
CREATE INDEX IF NOT EXISTS idx_inspections_material_category ON inspections(material_category);
CREATE INDEX IF NOT EXISTS idx_inspections_result ON inspections(inspection_result);
CREATE INDEX IF NOT EXISTS idx_inspections_defect_type ON inspections(defect_type);
CREATE INDEX IF NOT EXISTS idx_inspections_escalate_mrb ON inspections(escalate_mrb);

CREATE TABLE IF NOT EXISTS user_page_views (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	page_key TEXT NOT NULL,
	visited_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_page_views_visited_at ON user_page_views(visited_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_page_views_user_visited_at ON user_page_views(user_id, visited_at DESC);

CREATE TABLE IF NOT EXISTS material_issues (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	issue_no TEXT NOT NULL UNIQUE,
	status TEXT NOT NULL DEFAULT 'draft',
	source_type TEXT NOT NULL,
	severity TEXT NOT NULL,
	title TEXT NOT NULL,
	material_name TEXT NOT NULL,
	responsibility TEXT NOT NULL DEFAULT '',
	package_name TEXT NOT NULL,
	delivery_impact_flag INTEGER NOT NULL DEFAULT 0,
	root_cause_text TEXT NOT NULL,
	issue_occurred_at TEXT NOT NULL,
	due_at TEXT NOT NULL DEFAULT '',
	material_code TEXT NOT NULL,
	supplier_name TEXT NOT NULL,
	batch_no TEXT NOT NULL,
	original_mpn TEXT NOT NULL DEFAULT '',
	component_fault_rate TEXT NOT NULL,
	server_vendor TEXT NOT NULL,
	machine_project_name TEXT NOT NULL,
	wo_no TEXT NOT NULL DEFAULT '',
	server_sn TEXT NOT NULL DEFAULT '',
	machine_fault_rate TEXT NOT NULL,
	fault_code TEXT NOT NULL DEFAULT '',
	symptom TEXT NOT NULL,
	fru TEXT NOT NULL DEFAULT '',
	project_code TEXT NOT NULL,
	project_stage TEXT NOT NULL DEFAULT '',
	short_term_measure TEXT NOT NULL DEFAULT '',
	long_term_measure TEXT NOT NULL DEFAULT '',
	d8_report TEXT NOT NULL DEFAULT '[]',
	owner TEXT NOT NULL DEFAULT '',
	source_ref_id TEXT NOT NULL,
	source_ref_no TEXT NOT NULL,
	created_by INTEGER NOT NULL DEFAULT 0,
	created_by_name TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_material_issues_created_at ON material_issues(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_material_issues_status ON material_issues(status);
CREATE INDEX IF NOT EXISTS idx_material_issues_severity ON material_issues(severity);
CREATE INDEX IF NOT EXISTS idx_material_issues_delivery ON material_issues(delivery_impact_flag);

CREATE TABLE IF NOT EXISTS material_issue_push_settings (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	daily_enabled INTEGER NOT NULL DEFAULT 0,
	daily_time TEXT NOT NULL DEFAULT '18:00',
	endpoint_url TEXT NOT NULL DEFAULT '',
	bearer_token TEXT NOT NULL DEFAULT '',
	last_scheduled_date TEXT NOT NULL DEFAULT '',
	last_run_at TEXT NOT NULL DEFAULT '',
	last_run_summary TEXT NOT NULL DEFAULT '',
	updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO material_issue_push_settings (id, updated_at)
VALUES (1, CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS material_issue_push_logs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	issue_id INTEGER NOT NULL REFERENCES material_issues(id) ON DELETE CASCADE,
	issue_no TEXT NOT NULL,
	endpoint_url TEXT NOT NULL DEFAULT '',
	trigger_type TEXT NOT NULL,
	status TEXT NOT NULL,
	http_status INTEGER NOT NULL DEFAULT 0,
	message TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_material_issue_push_logs_issue_status
	ON material_issue_push_logs(issue_id, status);
CREATE INDEX IF NOT EXISTS idx_material_issue_push_logs_created_at
	ON material_issue_push_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS material_issue_sequences (day TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS material_issue_push_jobs (
 id TEXT PRIMARY KEY, request_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
 response_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);`
	_, err := conn.Exec(schema)
	if err != nil {
		return err
	}
	return ensureTableColumn(conn, "material_issues", "project_stage", "TEXT NOT NULL DEFAULT ''")
}

func ensureTableColumn(conn *sql.DB, tableName, columnName, columnDef string) error {
	rows, err := conn.Query(fmt.Sprintf("PRAGMA table_info(%s)", tableName))
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, colType string
		var notNull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &colType, &notNull, &dflt, &pk); err != nil {
			return err
		}
		if name == columnName {
			return nil
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	_, err = conn.Exec(fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s %s", tableName, columnName, columnDef))
	return err
}

func seedDefaultAdmin(conn *sql.DB) error {
	var existingHash string
	err := conn.QueryRow(`SELECT password_hash FROM users WHERE username = 'admin'`).Scan(&existingHash)
	if err == nil {
		return nil
	}

	hash, err := bcrypt.GenerateFromPassword([]byte("admin123"), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	now := time.Now().UTC().Format("2006-01-02 15:04:05")
	_, err = conn.Exec(
		`INSERT INTO users (username, display_name, password_hash, role, department, active, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
		"admin", "系统管理员", string(hash), "admin", "质量管理中心", now, now,
	)
	return err
}
