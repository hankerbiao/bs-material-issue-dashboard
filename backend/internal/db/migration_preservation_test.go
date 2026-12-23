package db

import (
	"path/filepath"
	"testing"
)

func TestMigrationPreservesLegacyData(t *testing.T) {
	path := filepath.Join(t.TempDir(), "portal.db")
	c, e := Init(path)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = c.Exec(`CREATE TABLE issues(id INTEGER PRIMARY KEY,title TEXT); INSERT INTO issues VALUES(1,'keep me')`); e != nil {
		t.Fatal(e)
	}
	c.Close()
	c, e = Init(path)
	if e != nil {
		t.Fatal(e)
	}
	defer c.Close()
	var title string
	if e = c.QueryRow(`SELECT title FROM issues WHERE id=1`).Scan(&title); e != nil || title != "keep me" {
		t.Fatalf("%s %v", title, e)
	}
}
