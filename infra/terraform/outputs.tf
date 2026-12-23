output "d1_database_id" {
  value       = cloudflare_d1_database.gavran_db.id
  description = "D1 SQLite database ID"
}

output "worker_name" {
  value = cloudflare_workers_script.gavran_api.name
}

output "pages_subdomain" {
  value = cloudflare_pages_project.gavran_web.subdomain
}
