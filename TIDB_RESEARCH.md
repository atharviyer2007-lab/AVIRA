Verified official guidance used for this migration:

- TiDB Cloud Starter and Essential public endpoints require TLS.
- TiDB Cloud uses Let's Encrypt certificates; Node clients using the system CA store can connect without a custom CA path.
- TiDB supports TLS 1.2 and TLS 1.3.
- The official Node.js mysql2 example uses mysql2/promise and SSL with minVersion TLSv1.2.

Sources:
- https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/
- https://docs.pingcap.com/developer/dev-guide-sample-application-nodejs-mysql2/
- https://docs.pingcap.com/tidbcloud/connect-to-tidb-cluster-serverless/
