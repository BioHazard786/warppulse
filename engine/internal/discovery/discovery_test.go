package discovery

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

// A crashed container must keep its monitor, or nobody is told that it is down.
func TestListKeepsStoppedContainers(t *testing.T) {
	sock := filepath.Join(t.TempDir(), "docker.sock")
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		up := `{"Names":["/up"],"State":"running","Labels":{"warppulse.url":"http://up","other":"x"}}`
		if r.URL.Query().Get("all") != "1" {
			w.Write([]byte("[" + up + "]"))
			return
		}
		w.Write([]byte(`[` + up + `,
			{"Names":["/crashed"],"State":"exited","Labels":{"warppulse.url":"http://crashed"}},
			{"Names":["/plain"],"State":"exited","Labels":{}},
			{"Names":["/app-run-1"],"State":"exited","Labels":{"warppulse.url":"http://up","com.docker.compose.oneoff":"True"}},
			{"Names":["/svc.1.old"],"State":"exited","Labels":{"warppulse.url":"http://up","com.docker.swarm.task.id":"t1"}}]`))
	}))
	srv.Listener.Close()
	srv.Listener = l
	srv.Start()
	defer srv.Close()

	got, err := List(context.Background(), sock)
	if err != nil || len(got) != 2 || got[0].Names[0] != "/up" || got[1].Names[0] != "/crashed" || len(got[0].Labels) != 1 {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestFromContainers(t *testing.T) {
	got, errs := FromContainers([]Container{
		{Names: []string{"/api"}, Labels: map[string]string{
			"warppulse.url": "https://api.example.com/health", "warppulse.interval": "30",
			"warppulse.tags": "prod, api", "warppulse.status-page": "acme",
		}},
		{Names: []string{"/db"}, Labels: map[string]string{"warppulse.url": "tcp://db:5432", "warppulse.name": "Postgres"}},
		{Names: []string{"/skip"}, Labels: map[string]string{"warppulse.url": "https://x.example", "warppulse.enable": "false"}},
		{Names: []string{"/plain"}, Labels: map[string]string{"com.example": "x"}},
		{Names: []string{"/bad"}, Labels: map[string]string{"warppulse.url": "ftp://x"}},
		{Names: []string{"/slow"}, Labels: map[string]string{"warppulse.url": "https://x.example", "warppulse.interval": "2"}},
	})
	if len(got) != 2 {
		t.Fatalf("got %+v", got)
	}
	api, db := got[0], got[1]
	if api.Key != "api" || api.Name != "api" || api.Type != "http" || api.Interval != 30 || api.StatusPage != "acme" ||
		len(api.Tags) != 2 || api.Tags[1] != "api" || api.Container != "api" {
		t.Fatalf("api %+v", api)
	}
	var cfg map[string]any
	json.Unmarshal(api.Config, &cfg)
	if cfg["url"] != "https://api.example.com/health" {
		t.Fatalf("api config %s", api.Config)
	}
	if db.Type != "tcp" || db.Name != "Postgres" || db.Interval != 60 || string(db.Config) != `{"host":"db","port":5432}` {
		t.Fatalf("db %+v %s", db, db.Config)
	}
	if len(errs) != 2 {
		t.Fatalf("want errors for /bad and /slow, got %v", errs)
	}
}
