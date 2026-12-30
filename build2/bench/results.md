01.01.2027

| case | b1 | b1 check | b2 | b2 check | mam | faster |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| cold | 11232 | 1928 | 9128 | 1593 | 30833 | b2 |
| worst-$mol_view-whitespace | 2485 | 1271 | 3192 | 1189 | 2752 | b1 |
| worst-$mol_view-type | 3126 | 1525 | 3514 | 1153 | 18070 | b1 |
| medium-$mol_string-whitespace | 2031 | 832 | 2762 | 698 | 1441 | mam |
| medium-$mol_string-type | 2521 | 882 | 2464 | 769 | 19518 | b2 |
| best-$mol_string_demo-whitespace | 2242 | 14 | 2040 | 14 | 1750 | mam |
| best-$mol_string_demo-type | 1630 | 14 | 1596 | 23 | 1636 | b2 |
| all-at-once | 2906 | 1487 | 2461 | 1480 | 3264 | b2 |

| builder | total_mb |
| --- | ---: |
| b1 | 1529.2 |
| b2 | 1679.3 |
| mam | 2007 |
