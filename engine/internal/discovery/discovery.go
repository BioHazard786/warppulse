// Package discovery turns Docker container labels into monitors:
//
//	warppulse.url          https://… (HTTP check) or tcp://host:port (TCP check); required
//	warppulse.name         monitor name (default: container name)
//	warppulse.interval     seconds, 10–86400 (default 60)
//	warppulse.tags         comma-separated tags (channels route by tag)
//	warppulse.status-page  slug of a status page to add the monitor to
//	warppulse.enable       "false" skips the container
package discovery

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/url"
	"strconv"
	"strings"

	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
)

type Container struct {
	Names  []string
	Labels map[string]string
}

// Monitor is a monitor wanted by a container's labels. Key is the container name,
// unique per Docker host.
type Monitor struct {
	Key, Name, Type, StatusPage, Container string
	Config                                 json.RawMessage
	Interval                               int
	Tags                                   []string
}

func FromContainers(cs []Container) ([]Monitor, []error) {
	var out []Monitor
	var errs []error
	for _, c := range cs {
		raw, ok := c.Labels["warppulse.url"]
		if !ok || c.Labels["warppulse.enable"] == "false" || len(c.Names) == 0 {
			continue
		}
		name := strings.TrimPrefix(c.Names[0], "/")
		m, err := parse(name, raw, c.Labels)
		if err != nil {
			errs = append(errs, fmt.Errorf("container %s: %w", name, err))
			continue
		}
		out = append(out, m)
	}
	return out, errs
}

func parse(name, raw string, labels map[string]string) (Monitor, error) {
	m := Monitor{Key: name, Container: name, Name: name, Interval: 60, StatusPage: labels["warppulse.status-page"]}
	if n := strings.TrimSpace(labels["warppulse.name"]); n != "" {
		m.Name = n
	}
	if v, ok := labels["warppulse.interval"]; ok {
		n, err := strconv.Atoi(v)
		if err != nil || n < 10 || n > 86400 {
			return m, fmt.Errorf("warppulse.interval must be 10–86400 seconds, got %q", v)
		}
		m.Interval = n
	}
	for t := range strings.SplitSeq(labels["warppulse.tags"], ",") {
		if t = strings.TrimSpace(t); t != "" {
			m.Tags = append(m.Tags, t)
		}
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" {
		return m, fmt.Errorf("warppulse.url %q is not a URL", raw)
	}
	switch u.Scheme {
	case "http", "https":
		m.Type = "http"
		m.Config, _ = json.Marshal(map[string]string{"url": raw})
	case "tcp":
		host, portText, err := net.SplitHostPort(u.Host)
		port, perr := strconv.Atoi(portText)
		if err != nil || perr != nil || port < 1 || port > 65535 {
			return m, fmt.Errorf("warppulse.url %q needs tcp://host:port", raw)
		}
		m.Type = "tcp"
		m.Config, _ = json.Marshal(map[string]any{"host": host, "port": port})
	default:
		return m, fmt.Errorf("warppulse.url %q: use http(s):// or tcp://", raw)
	}
	return m, nil
}

// MaxContainers bounds one report, so a host (or a misbehaving agent) cannot flood the database.
const MaxContainers = 200

// List returns the containers that carry a warppulse.url label. Stopped ones are included, so a
// crash is reported instead of silently removing the monitor; leftovers of one-off runs
// and replaced Swarm tasks are not, because nothing is meant to bring them back.
func List(ctx context.Context, socket string) ([]Container, error) {
	raw, err := hostinfo.DockerGet(ctx, socket, "/containers/json?all=1")
	if err != nil {
		return nil, err
	}
	var all []struct {
		Container
		State string
	}
	if err := json.Unmarshal(raw, &all); err != nil {
		return nil, fmt.Errorf("docker: %w", err)
	}
	var out []Container
	for _, c := range all {
		leftover := c.Labels["com.docker.compose.oneoff"] == "True" || c.Labels["com.docker.swarm.task.id"] != ""
		if leftover && c.State != "running" {
			continue
		}
		if _, ok := c.Labels["warppulse.url"]; ok && len(out) < MaxContainers {
			labels := map[string]string{}
			for k, v := range c.Labels {
				if strings.HasPrefix(k, "warppulse.") {
					labels[k] = v
				}
			}
			out = append(out, Container{Names: c.Names, Labels: labels})
		}
	}
	return out, nil
}
