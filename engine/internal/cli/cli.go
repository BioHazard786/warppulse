// Package cli is the warppulse command: plan, apply and export warppulse.yaml
// through the web app's /api/v1 with an org API key.
package cli

import (
	"bufio"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/config"
)

// Env looks up environment variables (os.Getenv in production).
type Env func(string) string

const usage = `usage:
  warppulse plan   -f warppulse.yaml      show what apply would change
  warppulse apply  -f warppulse.yaml [-y] apply it (asks first unless -y)
  warppulse export                         print the workspace as YAML
  warppulse version

environment: WARPPULSE_URL (dashboard URL), WARPPULSE_API_KEY (from the API keys page).
${VAR} in the file is replaced from the environment, e.g. for secret headers.`

type plan struct {
	Create, Update, Delete, Unchanged []string
}

func Run(args []string, env Env, stdin io.Reader, stdout io.Writer) error {
	if len(args) == 0 {
		return errors.New(usage)
	}
	if strings.TrimLeft(args[0], "-") == "version" {
		fmt.Fprintln(stdout, "warppulse", config.Version)
		return nil
	}
	fs := flag.NewFlagSet(args[0], flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	file := fs.String("f", "warppulse.yaml", "config file")
	yes := fs.Bool("y", false, "apply without asking")
	fs.BoolVar(yes, "yes", false, "apply without asking")
	if err := fs.Parse(args[1:]); err != nil {
		return fmt.Errorf("%w\n%s", err, usage)
	}
	c := client{base: strings.TrimRight(env("WARPPULSE_URL"), "/"), key: env("WARPPULSE_API_KEY")}
	if c.base == "" || c.key == "" {
		return errors.New("set WARPPULSE_URL and WARPPULSE_API_KEY")
	}

	switch args[0] {
	case "export":
		body, err := c.do(http.MethodGet, "/api/v1/config", "")
		if err == nil {
			_, err = stdout.Write(body)
		}
		return err
	case "plan", "apply":
		text, err := readConfig(*file, env)
		if err != nil {
			return err
		}
		p, err := c.plan("/api/v1/config/plan", text)
		if err != nil {
			return err
		}
		printPlan(stdout, p)
		if args[0] == "plan" || len(p.Create)+len(p.Update)+len(p.Delete) == 0 {
			return nil
		}
		if !*yes && !confirm(stdin, stdout) {
			return errors.New("apply cancelled")
		}
		if _, err := c.plan("/api/v1/config/apply", text); err != nil {
			return err
		}
		fmt.Fprintln(stdout, "Applied.")
		return nil
	default:
		return fmt.Errorf("unknown command %q\n%s", args[0], usage)
	}
}

var envRef = regexp.MustCompile(`\$\{([A-Za-z_][A-Za-z0-9_]*)\}`)

// readConfig loads the file and replaces ${VAR} (only that form, so a bare $ stays as written).
func readConfig(path string, env Env) (string, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	var missing []string
	text := envRef.ReplaceAllStringFunc(string(raw), func(ref string) string {
		name := envRef.FindStringSubmatch(ref)[1]
		v := env(name)
		if v == "" {
			missing = append(missing, name)
		}
		return v
	})
	if len(missing) > 0 {
		return "", fmt.Errorf("%s: environment variables not set: %s", path, strings.Join(missing, ", "))
	}
	return text, nil
}

func printPlan(w io.Writer, p plan) {
	for _, s := range []struct {
		mark  string
		names []string
	}{{"+", p.Create}, {"~", p.Update}, {"-", p.Delete}} {
		for _, n := range s.names {
			fmt.Fprintf(w, "  %s %s\n", s.mark, n)
		}
	}
	fmt.Fprintf(w, "%d to create, %d to update, %d to delete, %d unchanged.\n",
		len(p.Create), len(p.Update), len(p.Delete), len(p.Unchanged))
}

func confirm(stdin io.Reader, stdout io.Writer) bool {
	fmt.Fprint(stdout, "Apply these changes? Type yes: ")
	line, _ := bufio.NewReader(stdin).ReadString('\n')
	return strings.TrimSpace(line) == "yes"
}

type client struct{ base, key string }

func (c client) do(method, path, body string) ([]byte, error) {
	req, err := http.NewRequest(method, c.base+path, strings.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	req.Header.Set("Content-Type", "application/yaml")
	resp, err := (&http.Client{Timeout: time.Minute}).Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	out, err := io.ReadAll(io.LimitReader(resp.Body, 10<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 300 {
		var e struct{ Error string }
		if json.Unmarshal(out, &e) == nil && e.Error != "" {
			return nil, errors.New(e.Error)
		}
		return nil, fmt.Errorf("%s %s: HTTP %d", method, path, resp.StatusCode)
	}
	return out, nil
}

func (c client) plan(path, text string) (plan, error) {
	var p plan
	body, err := c.do(http.MethodPost, path, text)
	if err != nil {
		return p, err
	}
	return p, json.Unmarshal(body, &p)
}
