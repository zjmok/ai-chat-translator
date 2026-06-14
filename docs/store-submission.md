# 商店提交配置指南

## 概述

项目使用 [PlasmoHQ/bpp](https://github.com/PlasmoHQ/bpp) 通过 GitHub Actions 自动提交扩展到 Chrome Web Store 和 Edge Add-ons。

workflow 文件：`.github/workflows/submit.yml`，手动触发。

## 一、Chrome Web Store（$5 一次性费用）

### 1.1 注册开发者账号

1. 前往 [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
2. 使用 Google 账号登录
3. 支付 $5 一次性注册费
4. 同意开发者协议

### 1.2 创建扩展条目

1. 在 Dashboard 中点击「New Item」
2. 上传 `build/chrome-mv3-prod.zip`（首次必须手动上传）
3. 填写商品详情、截图、描述等
4. 保存草稿，记录 `extension_id`（URL 中的 32 位字符串）

### 1.3 获取 API 凭据

1. 前往 [Google Cloud Console](https://console.cloud.google.com/)
2. 创建项目（或选择已有项目）
3. 启用「Chrome Web Store API」
4. 创建 OAuth 2.0 凭据：
   - 类型：Web 应用
   - 记录 `client_id` 和 `client_secret`
5. 获取 `refresh_token`：
   - 使用 OAuth 2.0 Playground 或手动流程
   - Scope：`https://www.googleapis.com/auth/chromewebstore`
   - 需要先通过浏览器授权获取 `code`，再用 `code` 换取 `refresh_token`

### 1.4 生成 Refresh Token 示例

```
# 1. 浏览器访问（替换 YOUR_CLIENT_ID 和 REDIRECT_URI）：
https://accounts.google.com/o/oauth2/auth?client_id=YOUR_CLIENT_ID&redirect_uri=urn:ietf:wg:oauth:2.0:oob&response_type=code&scope=https://www.googleapis.com/auth/chromewebstore

# 2. 授权后获取 code，然后请求 refresh_token：
curl -X POST https://oauth2.googleapis.com/token \
  -d "client_id=YOUR_CLIENT_ID" \
  -d "client_secret=YOUR_CLIENT_SECRET" \
  -d "code=THE_AUTH_CODE" \
  -d "grant_type=authorization_code" \
  -d "redirect_uri=urn:ietf:wg:oauth:2.0:oob"
```

## 二、Edge Add-ons（免费）

### 2.1 注册开发者账号

1. 前往 [Microsoft Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview)
2. 使用 Microsoft 账号登录
3. 完成开发者注册（免费）

### 2.2 创建扩展条目

1. 在 Partner Center 中点击「+ New extension」
2. 上传 zip 包（首次必须手动上传）
3. 保存后记录 `product_id`（URL 中的 GUID）

### 2.3 获取 API 凭据

1. 前往 [Azure Portal](https://portal.azure.com/)
2. 搜索「App registrations」→「New registration」
3. 创建应用后记录 `client_id`（Application ID）和 `tenant_id`
4. 创建 Client Secret：「Certificates & secrets」→「New client secret」，记录 `client_secret`
5. 在 Partner Center 中关联 Azure AD 应用：
   - 进入扩展页面 →「Publish」→「API access」
   - 点击「Connect」链接 Azure AD 应用
6. 获取 Refresh Token：
   ```bash
   curl -X POST https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/token \
     -d "client_id=YOUR_CLIENT_ID" \
     -d "client_secret=YOUR_CLIENT_SECRET" \
     -d "grant_type=client_credentials" \
     -d "scope=https://api.partnercenter.microsoft.com/.default"
   ```

## 三、配置 GitHub Secret

在 GitHub 仓库页面：

```
Settings → Secrets and variables → Actions → New repository secret
```

- **Name**: `SUBMIT_KEYS`
- **Value**:

```json
{
  "chrome": {
    "clientId": "YOUR_CHROME_CLIENT_ID",
    "clientSecret": "YOUR_CHROME_CLIENT_SECRET",
    "refreshToken": "YOUR_CHROME_REFRESH_TOKEN",
    "extensionId": "YOUR_CHROME_EXTENSION_ID"
  },
  "edge": {
    "clientId": "YOUR_EDGE_CLIENT_ID",
    "clientSecret": "YOUR_EDGE_CLIENT_SECRET",
    "refreshToken": "YOUR_EDGE_REFRESH_TOKEN",
    "productId": "YOUR_EDGE_PRODUCT_ID"
  }
}
```

## 四、触发提交

在 GitHub Actions 页面找到「Submit to Web Store」workflow，点击「Run workflow」手动触发。

构建成功后 bpp 会自动将 zip 提交到配置的所有商店。

## 五、CI/CD 其他 Workflow

| Workflow | 触发条件 | 说明 |
|----------|---------|------|
| `ci.yml` | push/PR → `main` | 类型检查 + 构建验证 |
| `release.yml` | push `v*` tag | 构建 + 打包 + GitHub Release（附 zip） |
| `submit.yml` | 手动触发 | 提交到 Chrome/Edge 商店 |

### 发布流程

```bash
# 1. 更新 package.json 中的 version
# 2. 提交
git add .
git commit -m "release: v0.1.0"
git push

# 3. 打 tag 触发 Release
git tag v0.1.0
git push origin v0.1.0

# 4. （可选）在 GitHub Actions 手动触发 submit 提交商店
```
