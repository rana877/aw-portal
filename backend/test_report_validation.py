import urllib.request
import urllib.parse
import json
from decimal import Decimal

base_url = "http://127.0.0.1:8000"

print("Step 1: Authenticating as admin...")
login_payload = {
    "username": "admin",
    "password": "admin123"
}

try:
    # 1. Login
    data = urllib.parse.urlencode(login_payload).encode('utf-8')
    req = urllib.request.Request(f"{base_url}/auth/login", data=data, method="POST")
    req.add_header("Content-Type", "application/x-www-form-urlencoded")
    
    with urllib.request.urlopen(req) as res:
        token_data = json.loads(res.read().decode('utf-8'))
        token = token_data["access_token"]
        print("Authentication successful!")
        
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json"
    }

    # 2. Create a Client
    print("\nStep 2: Creating a test client...")
    client_payload = {
        "first_name": "John",
        "last_name": "Doe",
        "client1_dob": "1980-05-15",
        "client1_ssn_last4": "1234",
        "monthly_salary": 8000.00,
        "monthly_expense_budget": 5000.00,
        "insurance_deductibles": 1000.00,
        "floor_amount": 1000.00
    }
    req_client = urllib.request.Request(
        f"{base_url}/clients",
        data=json.dumps(client_payload).encode('utf-8'),
        headers=headers,
        method="POST"
    )
    with urllib.request.urlopen(req_client) as res_client:
        client = json.loads(res_client.read().decode('utf-8'))
        client_id = client["id"]
        print(f"Client created with ID: {client_id}")

    # 3. Create accounts (1 Retirement, 1 Trust, 1 Liability)
    print("\nStep 3: Creating accounts for the client...")
    
    # Retirement account
    ret_payload = {
        "account_type": "retirement",
        "account_subtype": "Roth IRA",
        "owner": "client1",
        "account_last4": "5555"
    }
    req_ret = urllib.request.Request(
        f"{base_url}/clients/{client_id}/accounts",
        data=json.dumps(ret_payload).encode('utf-8'),
        headers=headers,
        method="POST"
    )
    with urllib.request.urlopen(req_ret) as res_ret:
        ret_acc = json.loads(res_ret.read().decode('utf-8'))
        ret_id = ret_acc["id"]
        print(f"Retirement account created: {ret_id}")
        
    # Trust account
    trust_payload = {
        "account_type": "trust",
        "account_subtype": "Family Trust Property",
        "owner": "joint",
        "account_last4": "9999"
    }
    req_trust = urllib.request.Request(
        f"{base_url}/clients/{client_id}/accounts",
        data=json.dumps(trust_payload).encode('utf-8'),
        headers=headers,
        method="POST"
    )
    with urllib.request.urlopen(req_trust) as res_trust:
        trust_acc = json.loads(res_trust.read().decode('utf-8'))
        trust_id = trust_acc["id"]
        print(f"Trust account created: {trust_id}")

    # Liability account
    liab_payload = {
        "account_type": "liability",
        "account_subtype": "Home Mortgage",
        "owner": "joint",
        "account_last4": "1111",
        "interest_rate": 4.5
    }
    req_liab = urllib.request.Request(
        f"{base_url}/clients/{client_id}/accounts",
        data=json.dumps(liab_payload).encode('utf-8'),
        headers=headers,
        method="POST"
    )
    with urllib.request.urlopen(req_liab) as res_liab:
        liab_acc = json.loads(res_liab.read().decode('utf-8'))
        liab_id = liab_acc["id"]
        print(f"Liability account created: {liab_id}")

    # 4. Start Quarterly Report
    print("\nStep 4: Starting quarterly report...")
    req_start = urllib.request.Request(
        f"{base_url}/reports/start/{client_id}",
        headers=headers,
        method="POST"
    )
    with urllib.request.urlopen(req_start) as res_start:
        report_details = json.loads(res_start.read().decode('utf-8'))
        report_id = report_details["report_id"]
        print(f"Report started with ID: {report_id}")
        print(f"Initial empty fields: {report_details['empty_fields']}")

    # 5. Attempt generation (should fail due to missing retirement balance and trust Zillow value)
    print("\nStep 5: Testing validation failure on generate...")
    req_gen = urllib.request.Request(
        f"{base_url}/reports/{report_id}/generate",
        headers=headers,
        method="POST"
    )
    try:
        with urllib.request.urlopen(req_gen) as res_gen:
            print("Error: generation succeeded unexpectedly!")
    except urllib.error.HTTPError as he:
        print(f"Expected HTTP Error Code: {he.code}")
        body = json.loads(he.read().decode('utf-8'))
        print(f"Failing message: {body['detail']['message']}")
        print(f"Empty fields: {body['detail']['empty_fields']}")

    # 6. Update report balances to be valid
    # - Retirement balance = 15000.00
    # - Trust Zillow value = 450000.00
    # - Schwab balance = 0.00 (allowed to be 0!)
    # - Private reserve balance = 0.00 (allowed to be 0!)
    # - Liability balance = 300000.00 (liability - doesn't block > 0 check)
    print("\nStep 6: Updating report balances to valid states...")
    update_payload = {
        "balances": [
            {
                "account_id": ret_id,
                "balance": 15000.00,
                "is_carried_forward": False
            },
            {
                "account_id": trust_id,
                "balance": 0.00,
                "zillow_value": 450000.00,
                "is_carried_forward": False
            },
            {
                "account_id": liab_id,
                "balance": 300000.00,
                "is_carried_forward": False
            }
        ],
        "private_reserve_balance": 0.00,
        "schwab_balance": 0.00
    }
    
    req_update = urllib.request.Request(
        f"{base_url}/reports/{report_id}/balances",
        data=json.dumps(update_payload).encode('utf-8'),
        headers=headers,
        method="PUT"
    )
    with urllib.request.urlopen(req_update) as res_update:
        print("Balances successfully updated!")

    # 7. Check details empty fields (should be empty now!)
    print("\nStep 7: Re-fetching report details to check empty fields...")
    req_details = urllib.request.Request(
        f"{base_url}/reports/{report_id}",
        headers=headers,
        method="GET"
    )
    with urllib.request.urlopen(req_details) as res_details:
        details = json.loads(res_details.read().decode('utf-8'))
        print(f"Empty fields now: {details['empty_fields']}")

    # 8. Attempt generation (should now succeed!)
    print("\nStep 8: Re-testing generation (should succeed)...")
    with urllib.request.urlopen(req_gen) as res_gen:
        gen_body = json.loads(res_gen.read().decode('utf-8'))
        print(f"Generation response: {gen_body}")

except Exception as e:
    print(f"Request failed: {e}")
