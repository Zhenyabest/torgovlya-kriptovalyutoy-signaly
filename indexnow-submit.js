const fs = require('fs')
const path = require('path')
const https = require('https')

const siteUrl = "https://Zhenyabest.github.io/torgovlya-kriptovalyutoy-signaly"
const indexNowKey = "bf00c5d0518b69220af0aa0ffc5410bd"
const linksPath = path.join(__dirname, 'links.txt')
const logPath = path.join(__dirname, 'indexnow.log')

function log(line) {
    const text = String(line || '')
    process.stdout.write(text + '\n')
    try { fs.appendFileSync(logPath, text + '\n', 'utf-8') } catch {}
}

if (!fs.existsSync(linksPath)) {
    log('links.txt not found')
    process.exit(1)
}

const links = fs.readFileSync(linksPath, 'utf-8')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && line.startsWith('http'))

if (!links.length) {
    log('No URLs found in links.txt')
    process.exit(1)
}

const endpoints = ['api.indexnow.org', 'www.bing.com', 'yandex.com']
const agent = new https.Agent({ keepAlive: true, maxSockets: 1 })

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

async function submitToIndexNow(endpoint, urlList, retryCount = 1) {
    const host = siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')
    const payload = JSON.stringify({
        host,
        key: indexNowKey,
        keyLocation: siteUrl + '/' + indexNowKey + '.txt',
        urlList
    })

    const makeRequest = () => new Promise((resolve) => {
        const options = {
            hostname: endpoint,
            port: 443,
            path: '/indexnow',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
                'User-Agent': 'IndexNow-Submit-Script/1.0'
            },
            minVersion: 'TLSv1.2',
            ciphers: 'DEFAULT:!DH',
            agent
        }

        const req = https.request(options, (res) => {
            let data = ''
            res.on('data', chunk => data += chunk)
            res.on('end', () => {
                if (res.statusCode === 200 || res.statusCode === 202) {
                    resolve({ success: true, status: res.statusCode })
                } else {
                    resolve({ success: false, status: res.statusCode, data })
                }
            })
        })

        req.on('error', (e) => resolve({ success: false, error: e.message }))
        req.setTimeout(15000, () => {
            req.destroy()
            resolve({ success: false, error: 'Timeout' })
        })
        req.write(payload)
        req.end()
    })

    let result = await makeRequest()
    if (!result.success && retryCount > 0 && (result.error || result.status === 429)) {
        const wait = result.status === 429 ? 5000 : 2000
        await delay(wait)
        return submitToIndexNow(endpoint, urlList, retryCount - 1)
    }
    return result
}

async function main() {
    try { fs.writeFileSync(logPath, '', 'utf-8') } catch {}
    log('🚀 IndexNow submit started')
    log('Site URL: ' + siteUrl)
    log('Key file: ' + (siteUrl + '/' + indexNowKey + '.txt'))
    log('Links: ' + links.length)
    log('')

    const chunkSize = 100
    const chunks = []
    for (let i = 0; i < links.length; i += chunkSize) {
        chunks.push(links.slice(i, i + chunkSize))
    }

    for (const endpoint of endpoints) {
        log('🌐 Endpoint: ' + endpoint)
        let successCount = 0
        let failCount = 0
        for (let i = 0; i < chunks.length; i++) {
            process.stdout.write('   Sending chunk ' + (i + 1) + '/' + chunks.length + '... ')
            const result = await submitToIndexNow(endpoint, chunks[i])
            if (result.success) {
                successCount++
                log('✅ (' + result.status + ')')
            } else {
                failCount++
                if (result.error) {
                    log('❌ Error: ' + result.error)
                } else {
                    const preview = result.data ? String(result.data).slice(0, 120) : ''
                    log('⚠️ ' + result.status + ': ' + preview)
                }
            }

            if (!result.success && result.status === 429) break
            if (i < chunks.length - 1) {
                await delay(3000)
            }
        }
        log('   Done: ' + successCount + ' success, ' + failCount + ' fail')
        log('')
    }

    log('✅ All submissions finished!')
    log('Log saved to: ' + logPath)
}

main()
