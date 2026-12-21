
import sqlite3

connection = sqlite3.connect("database/smartreco.db")

query = """
SELECT user_id, product_id, interaction_type, created_at
FROM interactions
ORDER BY id DESC
LIMIT 10
"""

rows = connection.execute(query).fetchall()

print("\nLatest 10 interactions:")
for row in rows:
    print(row)

connection.close()
