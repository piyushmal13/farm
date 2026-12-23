terraform {
  required_version = ">= 1.6.0"
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.45"
    }
  }
}

provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

# 100% Free Tier: 5 GB SQLite storage, 5M reads/day, 100k writes/day
resource "cloudflare_d1_database" "gavran_db" {
  account_id = var.cloudflare_account_id
  name       = "gavran-farm-db"
}

# 100% Free Tier: 100,000 Worker API requests/day
resource "cloudflare_workers_script" "gavran_api" {
  account_id          = var.cloudflare_account_id
  name                = "gavran-farm-api"
  content             = file("${path.module}/../../dist-worker/index.js")
  module              = true
  compatibility_date  = "2026-12-24"
  compatibility_flags = ["nodejs_compat"]

  d1_database_binding {
    name        = "DB"
    database_id = cloudflare_d1_database.gavran_db.id
  }

  dynamic "secret_text_binding" {
    for_each = var.farm_sync_pin != "" ? [1] : []
    content {
      name = "FARM_SYNC_PIN"
      text = var.farm_sync_pin
    }
  }
}

# 100% Free Tier: Unlimited bandwidth & static hosting on Cloudflare Pages
resource "cloudflare_pages_project" "gavran_web" {
  account_id        = var.cloudflare_account_id
  name              = "gavran-farm-web"
  production_branch = "main"

  build_config {
    build_command   = "npm run build"
    destination_dir = "dist"
  }
}
