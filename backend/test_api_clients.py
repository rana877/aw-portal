import urllib.request
import urllib.parse
import json

base_url = "http://127.0.0.1:8000"

print("Step 1: Authenticating as admin...")
login_payload = {
    "username": "admin",
    "password": "admin123"
}

try:
    # 1. Login request (application/x-www-form-urlencoded)
    data = urllib.parse.urlencode(login_payload).encode('utf-8')
    req = urllib.request.Request(f"{base_url}/auth/login", data=data, method="POST")
    req.add_header("Content-Type", "application/x-www-form-urlencoded")
    
    with urllib.request.urlopen(req) as res:
        token_data = json.loads(res.read().decode('utf-8'))
        token = token_data["access_token"]
        print("Authentication successful!")
        
    # 2. Get clients request
    print("\nStep 2: Fetching GET /clients...")
    req_clients = urllib.request.Request(f"{base_url}/clients", method="GET")
    req_clients.add_header("Authorization", f"Bearer {token}")
    
    try:
        with urllib.request.urlopen(req_clients) as res_clients:
            print(f"Status Code: {res_clients.status}")
            print(f"Response: {res_clients.read().decode('utf-8')}")
    except urllib.error.HTTPError as he:
        print(f"HTTPError on GET /clients: Code {he.code}")
        print(f"Body: {he.read().decode('utf-8')}")

except Exception as e:
    print(f"Request failed: {e}")
