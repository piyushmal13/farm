variable "cloudflare_api_token" {
  type        = string
  sensitive   = true
  description = "Cloudflare API Token with Workers, D1, and Pages edit permissions"
}

variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare Account ID"
}

variable "farm_sync_pin" {
  type        = string
  sensitive   = true
  default     = ""
  description = "Optional security PIN (X-Farm-Key) protecting your farm database"
}
