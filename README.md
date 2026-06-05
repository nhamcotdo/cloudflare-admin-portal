# ☁️ Cloudflare Admin Portal

A secure, multi-tenant administrative portal for managing multiple Cloudflare accounts and zones from a single dashboard. Built on Next.js 16 (App Router), SQLite, and the official Cloudflare SDK, the portal allows administrators to manage DNS, cache, and WAF rulesets, and share granular access control with other users.

---

## 🌟 Key Features

*   **🔑 Secure Token Management**: Add and manage multiple Cloudflare API tokens. API tokens are encrypted in the local database using authenticated AES-256-GCM.
*   **🌐 DNS Record Manager**: Create, list, edit, and delete DNS records. Supports auto-paginated record fetching.
*   **⚡ Cache & Development Control**: Toggle Development Mode on/off, and purge cache (either the entire zone or specific files/URLs).
*   **🛡️ Rulesets & Custom WAF Rules**: Modify Cache Rules (`http_request_cache_settings`) and Firewall Custom Rules (`http_request_firewall_custom`), including single rule CRUD operations and bulk deletions.
*   **👥 Granular Resource Sharing**: Share access to specific domains, tokens, or all resources with other portal users. Assign specific permissions (`dns`, `cache`, `rules`) which are strictly validated server-side.
*   **📑 Audit Logging**: Critical security events (sharing, authentication, rules modification, password changes) are logged to both the database and system output with client IP mapping.

---

## 🔒 Security Architecture

*   **Cryptography**: Cloudflare tokens are encrypted with `AES-256-GCM` using keys derived from a unique environment `ENCRYPTION_KEY`.
*   **Passwords**: User passwords are encrypted using PBKDF2-SHA512 with 100,000 iterations and a unique 16-byte cryptographic salt.
*   **Session Management**: Local sessions use HMAC-SHA256 signed JSON cookies with strict expiration (15 minutes).
*   **SQL Injection Protection**: All SQLite queries are fully parameterized using the `sqlite` driver.
*   **Defense-in-depth Authorization**: Permissions are checked in database queries before retrieving or executing requests against Cloudflare API endpoints.

---

## 🚀 Getting Started

### Prerequisites

*   Node.js 18+ / 20+
*   npm or yarn

### Installation

1. Clone the repository and navigate to the project directory:
   ```bash
   git clone https://github.com/nhamcotdo/cloudflare-admin-portal.git
   cd cloudflare-admin-portal
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Set up your environment variables by creating a `.env.local` file:
   ```env
   # Must be a secure 32-byte (64-character) hex key
   ENCRYPTION_KEY=your_secure_hex_key_here
   ```

4. Run the database migrations (automatically triggered when the dev server or application starts):
   ```bash
   npm run dev
   ```

### Production Deployment with PM2

For production environments, you can run the application using the included PM2 ecosystem configuration:

1. Build the Next.js application:
   ```bash
   npm run build
   ```

2. Start the application with PM2:
   ```bash
   pm2 start ecosystem.config.js --env production
   ```

This runs the application in cluster mode, scaling across all available CPU cores.

### Nginx Reverse Proxy (Example)

To serve the portal securely over port 80/443 with SSL, we provide an example Nginx configuration at `nginx.example.conf`.

To configure Nginx:
1. Copy the configuration file to your Nginx configurations directory:
   ```bash
   cp nginx.example.conf /etc/nginx/sites-available/cloudflare-admin-portal
   ```
2. Link the configuration to enable it:
   ```bash
   ln -s /etc/nginx/sites-available/cloudflare-admin-portal /etc/nginx/sites-enabled/
   ```
3. Update the `server_name` and SSL certificate paths inside `/etc/nginx/sites-available/cloudflare-admin-portal` to match your domain.
4. Test and reload Nginx:
   ```bash
   nginx -t
   systemctl reload nginx
   ```

---

## 🛠️ User Administration CLI Scripts

For maximum security, there is no public user registration page. Creating accounts and resetting passwords must be executed directly on the server via terminal CLI scripts:

### 1. Create a New User
Run the create-user script with a username and password:
```bash
node scripts/create-user.js <username> <password>
```
*Example:*
```bash
node scripts/create-user.js admin MySecurePassword123!
```

### 2. Reset a User Password
Reset the password for an existing account:
```bash
node scripts/reset-password.js <username> <new-password>
```
*Example:*
```bash
node scripts/reset-password.js admin NewStrongPassword456$
```

---

## 💻 Tech Stack

*   **Framework**: [Next.js 16](https://nextjs.org/) (App Router, Tailwind CSS v4, Lucide Icons)
*   **Database**: SQLite with `sqlite3` and `sqlite` wrapper
*   **Cloudflare Client**: Official `@cloudflare/sdk`
*   **Styling**: Modern dark-themed glassmorphism interface

---

## 📝 License

This project is open-source and available under the [MIT License](LICENSE).
