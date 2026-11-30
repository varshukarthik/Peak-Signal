import urllib.request, json

base = 'http://127.0.0.1:8000'

def test_endpoint(name, path, method='GET', data=None):
    try:
        url = f'{base}{path}'
        req = urllib.request.Request(url, method=method)
        if data:
            req.add_header('Content-Type', 'application/json')
            body = json.dumps(data).encode('utf-8')
        else:
            body = None
        with urllib.request.urlopen(req, data=body, timeout=10) as resp:
            res = json.loads(resp.read().decode('utf-8'))
            print(f'PASS: {name} (status {resp.status})')
            return res
    except Exception as e:
        print(f'FAIL: {name} -> {e}')
        return None

print('=== TESTING BACKEND API ENDPOINTS ===')
test_endpoint('GET /api/portfolios', '/api/portfolios')
cap = test_endpoint('GET /api/portfolio/capacity', '/api/portfolio/capacity')
if cap:
    print(f"   Portfolio: {cap.get('portfolio_name')}, Capacity: {cap.get('allocated_capacity_kw')} kW, Peak: {cap.get('coincident_peak_kw')} kW, Headroom: {cap.get('headroom_kw')} kW, Status: {cap.get('status')}")

pk = test_endpoint('GET /api/portfolio/peak-contributors', '/api/portfolio/peak-contributors')
if pk:
    top1 = pk.get('top_contributors', [{}])[0].get('household_id') if pk.get('top_contributors') else 'None'
    print(f"   Total households: {pk.get('portfolio_household_count')}, Peak: {pk.get('portfolio_coincident_peak_kw')} kW, Top 1: {top1}")

prof = test_endpoint('GET /api/portfolio/households/MAC000010/profile', '/api/portfolio/households/MAC000010/profile')
if prof:
    print(f"   Household: {prof.get('household_id')}, Mean: {prof.get('stats', {}).get('daily_mean_kwh')} kWh, Classification: {prof.get('classification')}")

rep = test_endpoint('GET /api/reports/capacity-plan', '/api/reports/capacity-plan')
if rep:
    print(f"   Report generated at: {rep.get('generated_at')}, Portfolio: {rep.get('portfolio', {}).get('portfolio_name')}")

scen_data = {
    'scenario_name': 'Test Capacity Scenario',
    'scenario_type': 'capacity',
    'scenario_capacity_kw': 75.0,
    'hour': 18
}
scen = test_endpoint('POST /api/scenarios/run (capacity)', '/api/scenarios/run', method='POST', data=scen_data)
if scen:
    print(f"   Scenario result: {scen.get('scenario_name')}, baseline: {scen.get('baseline_prediction_kwh')}, scenario: {scen.get('scenario_prediction_kwh')}")
    if scen.get('capacity_analysis'):
        print(f"   Capacity analysis: {scen.get('capacity_analysis')}")
