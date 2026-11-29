// Command warppulse manages a workspace's monitors as code (warppulse.yaml).
package main

import (
	"fmt"
	"os"

	"github.com/BioHazard786/warppulse/engine/internal/cli"
)

func main() {
	if err := cli.Run(os.Args[1:], os.Getenv, os.Stdin, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
