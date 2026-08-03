import { TopBar, Card, EmptyState } from "@/components/ui";
import { IconShield } from "@/components/icons";
import { getAuditLogs } from "@/lib/data/admin";

export default async function AuditLogsPage() {
  const logs = await getAuditLogs();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Audit Logs" back />
      <div className="px-4 py-4 space-y-3">
        {logs.length === 0 ? (
          <EmptyState
            icon={<IconShield size={40} />}
            title="No audit logs"
            description="Admin actions will be logged here."
          />
        ) : (
          logs.map((log: any) => (
            <Card key={log.id} className="mb-3">
              <div className="flex items-start justify-between mb-1">
                <h3 className="font-semibold text-ink text-sm capitalize">
                  {log.action?.replace("_", " ")}
                </h3>
                <span className="text-[10px] text-muted">
                  {new Date(log.created_at).toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <p className="text-xs text-muted">
                By: {log.admin?.full_name ?? "System"}
              </p>
              {log.details && (
                <p className="text-xs text-muted mt-1">{log.details}</p>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
