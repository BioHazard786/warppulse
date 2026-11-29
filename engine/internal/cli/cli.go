// Package cli is the warppulse command: plan, apply and export warppulse.yaml
// through the web app's /api/v1 with an org API key.
package cli

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/BioHazard786/warppulse/engine/internal/config"
)

// Env looks up environment variables (os.Getenv in production).
type Env func(string) string

const long = `Keep a workspace's monitors in a YAML file and apply it like code:

  warppulse export > warppulse.yaml
  warppulse plan
  warppulse apply

Environment: WARPPULSE_URL (dashboard URL), WARPPULSE_API_KEY (from the API keys page).
${VAR} in the file is replaced from the environment, e.g. for secret headers.`

type plan struct {
	Create, Update, Delete, Unchanged []string
}

func Run(args []string, env Env, stdin io.Reader, stdout io.Writer) error {
	root := &cobra.Command{
		Use:           "warppulse",
		Short:         "Manage Warppulse uptime monitors as code",
		Long:          long,
		Version:       config.Version,
		SilenceErrors: true, // main prints the error
		SilenceUsage:  true,
	}
	root.SetVersionTemplate("warppulse {{.Version}}\n")
	root.SetArgs(args)
	root.SetOut(stdout)

	var file string
	var yes bool
	planCmd := &cobra.Command{
		Use:   "plan",
		Short: "Show what apply would change",
		Args:  cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			_, _, _, err := showPlan(env, file, stdout)
			return err
		},
	}
	applyCmd := &cobra.Command{
		Use:   "apply",
		Short: "Show the plan, ask, then apply it",
		Args:  cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			c, text, p, err := showPlan(env, file, stdout)
			if err != nil || len(p.Create)+len(p.Update)+len(p.Delete) == 0 {
				return err
			}
			if !yes && !confirm(stdin, stdout) {
				return errors.New("apply cancelled")
			}
			if _, err := c.plan("/api/v1/config/apply", text); err != nil {
				return err
			}
			fmt.Fprintln(stdout, "Applied.")
			return nil
		},
	}
	for _, cmd := range []*cobra.Command{planCmd, applyCmd} {
		cmd.Flags().StringVarP(&file, "file", "f", "warppulse.yaml", "config file")
	}
	applyCmd.Flags().BoolVarP(&yes, "yes", "y", false, "apply without asking")

	root.AddCommand(planCmd, applyCmd, &cobra.Command{
		Use:   "export",
		Short: "Print the workspace as YAML",
		Args:  cobra.NoArgs,
		RunE: func(*cobra.Command, []string) error {
			c, err := newClient(env)
			if err != nil {
				return err
			}
			body, err := c.do(http.MethodGet, "/api/v1/config", "")
			if err == nil {
				_, err = stdout.Write(body)
			}
			return err
		},
	}, &cobra.Command{
		Use:   "version",
		Short: "Print the version",
		Args:  cobra.NoArgs,
		Run: func(*cobra.Command, []string) {
			fmt.Fprintln(stdout, "warppulse", config.Version)
		},
	})
	return root.Execute()
}

func newClient(env Env) (client, error) {
	c := client{base: strings.TrimRight(env("WARPPULSE_URL"), "/"), key: env("WARPPULSE_API_KEY")}
	if c.base == "" || c.key == "" {
		return c, errors.New("set WARPPULSE_URL and WARPPULSE_API_KEY")
	}
	return c, nil
}

// showPlan prints what applying the file would change; apply goes on with the same client and text.
func showPlan(env Env, file string, stdout io.Writer) (c client, text string, p plan, err error) {
	if c, err = newClient(env); err != nil {
		return
	}
	if text, err = readConfig(file, env); err != nil {
		return
	}
	if p, err = c.plan("/api/v1/config/plan", text); err != nil {
		return
	}
	printPlan(stdout, p)
	return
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
