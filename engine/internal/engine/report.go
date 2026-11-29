package engine

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// SendMonthlyReports queues last month's SLA summary for every workspace that has not
// had it yet: one e-mail per owner, admin and client, linking to the full report page.
func (e *Engine) SendMonthlyReports(ctx context.Context) {
	now := e.now().UTC()
	to := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	from := to.AddDate(0, -1, 0)
	month := from.Format("2006-01")
	reports, err := e.store.PendingReports(ctx, month, from, to)
	if err != nil {
		e.log.Error("loading monthly reports failed", "error", err)
		return
	}
	for _, r := range reports {
		var b strings.Builder
		fmt.Fprintf(&b, "Uptime for %s in %s:\n\n", r.OrgName, from.Format("January 2006"))
		for _, row := range r.Rows {
			uptime := "no data"
			if row.Total > 0 {
				uptime = fmt.Sprintf("%.2f%%", float64(row.Up)*100/float64(row.Total))
			}
			fmt.Fprintf(&b, "  %s: %s, %d incident%s\n", row.Name, uptime, row.IncidentCount, map[bool]string{true: "", false: "s"}[row.IncidentCount == 1])
		}
		if e.baseURL != "" {
			fmt.Fprintf(&b, "\nFull report (print it to PDF from there): %s/reports?month=%s\n", e.baseURL, month)
		}
		subject := fmt.Sprintf("%s uptime report, %s", r.OrgName, from.Format("January 2006"))
		for _, to := range r.Recipients {
			// One mail per person, so recipients never see each other's addresses.
			if err := e.store.Enqueue(ctx, "email", "", map[string]any{"to": []string{to}, "subject": subject, "body": b.String()}, now); err != nil {
				e.log.Error("queueing monthly report failed", "org", r.OrgID, "error", err)
			}
		}
		if err := e.store.MarkReportSent(ctx, r.OrgID, month, now); err != nil {
			e.log.Error("recording monthly report failed", "org", r.OrgID, "error", err)
		}
	}
}
