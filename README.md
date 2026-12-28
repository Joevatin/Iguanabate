# Iguana Frontline

South Florida iguana abatement site. Customers place orders on the homepage. Employees sign in to see those jobs.

The main address is https://iguanafrontline.com. Requests for iguanaabatement.com, www.iguanaabatement.com, and www.iguanafrontline.com redirect there.

## Run

```powershell
py server.py
```

Open http://127.0.0.1:5179/

Crew sign-in: http://127.0.0.1:5179/employee.html

The first start creates the employee login and writes it to `data/employee-login.txt`. That file stays on this computer and is not part of the site files.

`py -m http.server` is not enough. Orders and the job board need `server.py`.
