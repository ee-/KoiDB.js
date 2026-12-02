# baseline

## node (5 rounds)

browser: n/a
core gzip: 2939 B of 10240 B (within budget)
timer-pair overhead ms: 0.000 [0.000..0.000] range 0.000 relative 0.0%
clock resolution ms: 0.00004100 [0.00004100..0.00004100] range 0 relative 0.0%

### Point workloads (scale|workload|implementation)

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|ycsb-a\|koi | throughput | 842534.418 [520334.038..1010751.873] range 490417.835 relative 58.2% |
| 100000\|ycsb-a\|koi | p50Ms | 0.001 [0.001..0.002] range 0.001 relative 50.0% |
| 100000\|ycsb-a\|koi | p99Ms | 0.002 [0.002..0.004] range 0.001 relative 51.7% |
| 100000\|ycsb-a\|koi | readThroughput | 421267.209 [260167.019..505375.937] range 245208.917 relative 58.2% |
| 100000\|ycsb-a\|koi | readP50Ms | 0.001 [0.001..0.001] range 0.000 relative 44.0% |
| 100000\|ycsb-a\|koi | readP99Ms | 0.002 [0.001..0.002] range 0.001 relative 51.3% |
| 100000\|ycsb-a\|koi | updateThroughput | 421267.209 [260167.019..505375.937] range 245208.917 relative 58.2% |
| 100000\|ycsb-a\|koi | updateP50Ms | 0.002 [0.002..0.002] range 0.001 relative 40.9% |
| 100000\|ycsb-a\|koi | updateP99Ms | 0.003 [0.002..0.004] range 0.002 relative 74.2% |
| 100000\|ycsb-a\|lokijs | throughput | 41842.957 [38032.102..41976.817] range 3944.715 relative 9.4% |
| 100000\|ycsb-a\|lokijs | p50Ms | 0.036 [0.034..0.040] range 0.006 relative 18.2% |
| 100000\|ycsb-a\|lokijs | p99Ms | 0.063 [0.061..0.164] range 0.103 relative 164.2% |
| 100000\|ycsb-a\|lokijs | readThroughput | 20921.478 [19016.051..20988.408] range 1972.357 relative 9.4% |
| 100000\|ycsb-a\|lokijs | readP50Ms | 0.001 [0.001..0.001] range 0.001 relative 63.7% |
| 100000\|ycsb-a\|lokijs | readP99Ms | 0.002 [0.002..0.004] range 0.002 relative 117.4% |
| 100000\|ycsb-a\|lokijs | updateThroughput | 20921.478 [19016.051..20988.408] range 1972.357 relative 9.4% |
| 100000\|ycsb-a\|lokijs | updateP50Ms | 0.045 [0.043..0.063] range 0.019 relative 42.3% |
| 100000\|ycsb-a\|lokijs | updateP99Ms | 0.066 [0.064..0.217] range 0.154 relative 233.7% |
| 100000\|ycsb-a\|native | throughput | 11443011.419 [4022043.210..15311004.785] range 11288961.575 relative 98.7% |
| 100000\|ycsb-a\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 160.1% |
| 100000\|ycsb-a\|native | p99Ms | 0.001 [0.000..0.001] range 0.001 relative 100.0% |
| 100000\|ycsb-a\|native | readThroughput | 5721505.710 [2011021.605..7655502.392] range 5644480.787 relative 98.7% |
| 100000\|ycsb-a\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 151.2% |
| 100000\|ycsb-a\|native | readP99Ms | 0.001 [0.000..0.001] range 0.001 relative 92.3% |
| 100000\|ycsb-a\|native | updateThroughput | 5721505.710 [2011021.605..7655502.392] range 5644480.787 relative 98.7% |
| 100000\|ycsb-a\|native | updateP50Ms | 0.000 [0.000..0.001] range 0.000 relative 166.8% |
| 100000\|ycsb-a\|native | updateP99Ms | 0.001 [0.000..0.001] range 0.001 relative 93.7% |
| 100000\|ycsb-b\|koi | throughput | 1183587.593 [502863.881..1199322.383] range 696458.502 relative 58.8% |
| 100000\|ycsb-b\|koi | p50Ms | 0.001 [0.001..0.002] range 0.001 relative 95.2% |
| 100000\|ycsb-b\|koi | p99Ms | 0.002 [0.002..0.004] range 0.002 relative 93.8% |
| 100000\|ycsb-b\|koi | readThroughput | 1127248.824 [478927.560..1142234.637] range 663307.077 relative 58.8% |
| 100000\|ycsb-b\|koi | readP50Ms | 0.001 [0.001..0.002] range 0.001 relative 90.5% |
| 100000\|ycsb-b\|koi | readP99Ms | 0.001 [0.001..0.002] range 0.001 relative 76.4% |
| 100000\|ycsb-b\|koi | updateThroughput | 56338.769 [23936.321..57087.745] range 33151.425 relative 58.8% |
| 100000\|ycsb-b\|koi | updateP50Ms | 0.002 [0.002..0.003] range 0.002 relative 93.1% |
| 100000\|ycsb-b\|koi | updateP99Ms | 0.003 [0.003..0.007] range 0.004 relative 165.1% |
| 100000\|ycsb-b\|lokijs | throughput | 292187.100 [258273.495..327598.092] range 69324.596 relative 23.7% |
| 100000\|ycsb-b\|lokijs | p50Ms | 0.001 [0.001..0.001] range 0.000 relative 15.8% |
| 100000\|ycsb-b\|lokijs | p99Ms | 0.050 [0.046..0.054] range 0.008 relative 16.1% |
| 100000\|ycsb-b\|lokijs | readThroughput | 278278.994 [245979.677..312004.423] range 66024.745 relative 23.7% |
| 100000\|ycsb-b\|lokijs | readP50Ms | 0.001 [0.001..0.001] range 0.000 relative 10.6% |
| 100000\|ycsb-b\|lokijs | readP99Ms | 0.002 [0.001..0.002] range 0.000 relative 19.5% |
| 100000\|ycsb-b\|lokijs | updateThroughput | 13908.106 [12293.818..15593.669] range 3299.851 relative 23.7% |
| 100000\|ycsb-b\|lokijs | updateP50Ms | 0.046 [0.043..0.049] range 0.006 relative 14.2% |
| 100000\|ycsb-b\|lokijs | updateP99Ms | 0.063 [0.060..0.073] range 0.014 relative 21.9% |
| 100000\|ycsb-b\|native | throughput | 25769963.561 [6243306.655..38621446.103] range 32378139.448 relative 125.6% |
| 100000\|ycsb-b\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 401.2% |
| 100000\|ycsb-b\|native | p99Ms | 0.000 [0.000..0.001] range 0.001 relative 166.7% |
| 100000\|ycsb-b\|native | readThroughput | 24543313.296 [5946125.258..36783065.268] range 30836940.010 relative 125.6% |
| 100000\|ycsb-b\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 401.2% |
| 100000\|ycsb-b\|native | readP99Ms | 0.000 [0.000..0.001] range 0.001 relative 166.7% |
| 100000\|ycsb-b\|native | updateThroughput | 1226650.266 [297181.397..1838380.834] range 1541199.438 relative 125.6% |
| 100000\|ycsb-b\|native | updateP50Ms | 0.000 [0.000..0.001] range 0.001 relative 349.1% |
| 100000\|ycsb-b\|native | updateP99Ms | 0.000 [0.000..0.001] range 0.001 relative 172.9% |
| 100000\|ycsb-c\|koi | throughput | 1084874.075 [933275.949..1257386.043] range 324110.093 relative 29.9% |
| 100000\|ycsb-c\|koi | p50Ms | 0.001 [0.001..0.001] range 0.000 relative 21.7% |
| 100000\|ycsb-c\|koi | p99Ms | 0.001 [0.001..0.002] range 0.000 relative 22.1% |
| 100000\|ycsb-c\|koi | readThroughput | 1084874.075 [933275.949..1257386.043] range 324110.093 relative 29.9% |
| 100000\|ycsb-c\|koi | readP50Ms | 0.001 [0.001..0.001] range 0.000 relative 21.7% |
| 100000\|ycsb-c\|koi | readP99Ms | 0.001 [0.001..0.002] range 0.000 relative 22.1% |
| 100000\|ycsb-c\|koi | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | throughput | 1180855.382 [1033282.459..1324141.584] range 290859.125 relative 24.6% |
| 100000\|ycsb-c\|lokijs | p50Ms | 0.001 [0.001..0.001] range 0.000 relative 11.7% |
| 100000\|ycsb-c\|lokijs | p99Ms | 0.001 [0.001..0.001] range 0.000 relative 29.7% |
| 100000\|ycsb-c\|lokijs | readThroughput | 1180855.382 [1033282.459..1324141.584] range 290859.125 relative 24.6% |
| 100000\|ycsb-c\|lokijs | readP50Ms | 0.001 [0.001..0.001] range 0.000 relative 11.7% |
| 100000\|ycsb-c\|lokijs | readP99Ms | 0.001 [0.001..0.001] range 0.000 relative 29.7% |
| 100000\|ycsb-c\|lokijs | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | throughput | 35957749.644 [22820560.412..43050624.665] range 20230064.252 relative 56.3% |
| 100000\|ycsb-c\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 495.2% |
| 100000\|ycsb-c\|native | p99Ms | 0.000 [0.000..0.001] range 0.000 relative 142.8% |
| 100000\|ycsb-c\|native | readThroughput | 35957749.644 [22820560.412..43050624.665] range 20230064.252 relative 56.3% |
| 100000\|ycsb-c\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 495.2% |
| 100000\|ycsb-c\|native | readP99Ms | 0.000 [0.000..0.001] range 0.000 relative 142.8% |
| 100000\|ycsb-c\|native | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|koi | throughput | 1446914.079 [795364.573..1456592.771] range 661228.198 relative 45.7% |
| 10000\|ycsb-a\|koi | p50Ms | 0.001 [0.001..0.001] range 0.000 relative 40.0% |
| 10000\|ycsb-a\|koi | p99Ms | 0.002 [0.002..0.002] range 0.001 relative 47.6% |
| 10000\|ycsb-a\|koi | readThroughput | 723457.039 [397682.286..728296.385] range 330614.099 relative 45.7% |
| 10000\|ycsb-a\|koi | readP50Ms | 0.000 [0.000..0.001] range 0.000 relative 112.6% |
| 10000\|ycsb-a\|koi | readP99Ms | 0.001 [0.001..0.001] range 0.001 relative 59.0% |
| 10000\|ycsb-a\|koi | updateThroughput | 723457.039 [397682.286..728296.385] range 330614.099 relative 45.7% |
| 10000\|ycsb-a\|koi | updateP50Ms | 0.001 [0.001..0.001] range 0.001 relative 59.2% |
| 10000\|ycsb-a\|koi | updateP99Ms | 0.002 [0.002..0.003] range 0.001 relative 47.7% |
| 10000\|ycsb-a\|lokijs | throughput | 273495.729 [191561.732..284550.874] range 92989.142 relative 34.0% |
| 10000\|ycsb-a\|lokijs | p50Ms | 0.005 [0.005..0.006] range 0.001 relative 28.7% |
| 10000\|ycsb-a\|lokijs | p99Ms | 0.009 [0.009..0.015] range 0.006 relative 68.6% |
| 10000\|ycsb-a\|lokijs | readThroughput | 136747.864 [95780.866..142275.437] range 46494.571 relative 34.0% |
| 10000\|ycsb-a\|lokijs | readP50Ms | 0.000 [0.000..0.001] range 0.000 relative 90.8% |
| 10000\|ycsb-a\|lokijs | readP99Ms | 0.001 [0.001..0.002] range 0.001 relative 81.8% |
| 10000\|ycsb-a\|lokijs | updateThroughput | 136747.864 [95780.866..142275.437] range 46494.571 relative 34.0% |
| 10000\|ycsb-a\|lokijs | updateP50Ms | 0.007 [0.006..0.010] range 0.003 relative 45.5% |
| 10000\|ycsb-a\|lokijs | updateP99Ms | 0.010 [0.009..0.023] range 0.014 relative 138.8% |
| 10000\|ycsb-a\|native | throughput | 37959163.532 [11933816.248..41721585.601] range 29787769.353 relative 78.5% |
| 10000\|ycsb-a\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 197.6% |
| 10000\|ycsb-a\|native | p99Ms | 0.000 [0.000..0.001] range 0.000 relative 180.8% |
| 10000\|ycsb-a\|native | readThroughput | 18979581.766 [5966908.124..20860792.801] range 14893884.676 relative 78.5% |
| 10000\|ycsb-a\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 102.4% |
| 10000\|ycsb-a\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 200.0% |
| 10000\|ycsb-a\|native | updateThroughput | 18979581.766 [5966908.124..20860792.801] range 14893884.676 relative 78.5% |
| 10000\|ycsb-a\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 297.6% |
| 10000\|ycsb-a\|native | updateP99Ms | 0.000 [0.000..0.001] range 0.000 relative 200.5% |
| 10000\|ycsb-b\|koi | throughput | 1859282.036 [1088771.140..1963886.324] range 875115.183 relative 47.1% |
| 10000\|ycsb-b\|koi | p50Ms | 0.001 [0.001..0.001] range 0.000 relative 69.3% |
| 10000\|ycsb-b\|koi | p99Ms | 0.002 [0.001..0.002] range 0.001 relative 62.4% |
| 10000\|ycsb-b\|koi | readThroughput | 1766132.006 [1034223.706..1865495.619] range 831271.913 relative 47.1% |
| 10000\|ycsb-b\|koi | readP50Ms | 0.001 [0.001..0.001] range 0.000 relative 66.8% |
| 10000\|ycsb-b\|koi | readP99Ms | 0.001 [0.001..0.002] range 0.001 relative 72.6% |
| 10000\|ycsb-b\|koi | updateThroughput | 93150.030 [54547.434..98390.705] range 43843.271 relative 47.1% |
| 10000\|ycsb-b\|koi | updateP50Ms | 0.002 [0.001..0.002] range 0.001 relative 48.7% |
| 10000\|ycsb-b\|koi | updateP99Ms | 0.002 [0.002..0.006] range 0.004 relative 186.5% |
| 10000\|ycsb-b\|lokijs | throughput | 1348981.519 [1032151.520..1403348.052] range 371196.532 relative 27.5% |
| 10000\|ycsb-b\|lokijs | p50Ms | 0.000 [0.000..0.001] range 0.000 relative 50.0% |
| 10000\|ycsb-b\|lokijs | p99Ms | 0.007 [0.007..0.008] range 0.001 relative 16.6% |
| 10000\|ycsb-b\|lokijs | readThroughput | 1281397.545 [980440.729..1333040.314] range 352599.586 relative 27.5% |
| 10000\|ycsb-b\|lokijs | readP50Ms | 0.000 [0.000..0.001] range 0.000 relative 40.1% |
| 10000\|ycsb-b\|lokijs | readP99Ms | 0.001 [0.001..0.001] range 0.001 relative 72.1% |
| 10000\|ycsb-b\|lokijs | updateThroughput | 67583.974 [51710.791..70307.737] range 18596.946 relative 27.5% |
| 10000\|ycsb-b\|lokijs | updateP50Ms | 0.007 [0.006..0.007] range 0.001 relative 18.5% |
| 10000\|ycsb-b\|lokijs | updateP99Ms | 0.009 [0.008..0.017] range 0.009 relative 97.7% |
| 10000\|ycsb-b\|native | throughput | 55745891.644 [40421610.875..58777918.899] range 18356308.024 relative 32.9% |
| 10000\|ycsb-b\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 2.4% |
| 10000\|ycsb-b\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 132.8% |
| 10000\|ycsb-b\|native | readThroughput | 52953022.473 [38396488.170..55833145.162] range 17436656.992 relative 32.9% |
| 10000\|ycsb-b\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 2.4% |
| 10000\|ycsb-b\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 133.6% |
| 10000\|ycsb-b\|native | updateThroughput | 2792869.171 [2025122.705..2944773.737] range 919651.032 relative 32.9% |
| 10000\|ycsb-b\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 97.6% |
| 10000\|ycsb-b\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 174.3% |
| 10000\|ycsb-c\|koi | throughput | 1745239.811 [857678.649..1864571.278] range 1006892.629 relative 57.7% |
| 10000\|ycsb-c\|koi | p50Ms | 0.001 [0.001..0.001] range 0.001 relative 107.8% |
| 10000\|ycsb-c\|koi | p99Ms | 0.001 [0.001..0.002] range 0.001 relative 95.4% |
| 10000\|ycsb-c\|koi | readThroughput | 1745239.811 [857678.649..1864571.278] range 1006892.629 relative 57.7% |
| 10000\|ycsb-c\|koi | readP50Ms | 0.001 [0.001..0.001] range 0.001 relative 107.8% |
| 10000\|ycsb-c\|koi | readP99Ms | 0.001 [0.001..0.002] range 0.001 relative 95.4% |
| 10000\|ycsb-c\|koi | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | throughput | 2335476.620 [1308304.737..2491776.256] range 1183471.519 relative 50.7% |
| 10000\|ycsb-c\|lokijs | p50Ms | 0.000 [0.000..0.001] range 0.000 relative 111.2% |
| 10000\|ycsb-c\|lokijs | p99Ms | 0.001 [0.001..0.001] range 0.001 relative 111.7% |
| 10000\|ycsb-c\|lokijs | readThroughput | 2335476.620 [1308304.737..2491776.256] range 1183471.519 relative 50.7% |
| 10000\|ycsb-c\|lokijs | readP50Ms | 0.000 [0.000..0.001] range 0.000 relative 111.2% |
| 10000\|ycsb-c\|lokijs | readP99Ms | 0.001 [0.001..0.001] range 0.001 relative 111.7% |
| 10000\|ycsb-c\|lokijs | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | throughput | 61614800.697 [22714543.119..63559322.034] range 40844778.915 relative 66.3% |
| 10000\|ycsb-c\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 2.4% |
| 10000\|ycsb-c\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 347.6% |
| 10000\|ycsb-c\|native | readThroughput | 61614800.697 [22714543.119..63559322.034] range 40844778.915 relative 66.3% |
| 10000\|ycsb-c\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 2.4% |
| 10000\|ycsb-c\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 347.6% |
| 10000\|ycsb-c\|native | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |

### Cold start

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|koi | meanMs | 0.002 [0.002..0.002] range 0.000 relative 22.6% |
| 100000\|koi | p50Ms | 0.001 [0.001..0.001] range 0.000 relative 11.1% |
| 100000\|koi | p99Ms | 0.020 [0.017..0.026] range 0.009 relative 43.1% |
| 100000\|koi | minMs | 0.001 [0.001..0.001] range 0.000 relative 11.5% |
| 100000\|koi | maxMs | 0.020 [0.017..0.026] range 0.009 relative 43.1% |
| 100000\|lokijs | meanMs | 0.012 [0.011..0.013] range 0.002 relative 20.4% |
| 100000\|lokijs | p50Ms | 0.006 [0.006..0.007] range 0.001 relative 20.1% |
| 100000\|lokijs | p99Ms | 0.083 [0.075..0.098] range 0.023 relative 27.6% |
| 100000\|lokijs | minMs | 0.006 [0.005..0.007] range 0.001 relative 21.4% |
| 100000\|lokijs | maxMs | 0.083 [0.075..0.098] range 0.023 relative 27.6% |
| 100000\|native | meanMs | 0.001 [0.000..0.001] range 0.000 relative 48.6% |
| 100000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 1.2% |
| 100000\|native | p99Ms | 0.014 [0.008..0.015] range 0.007 relative 51.3% |
| 100000\|native | minMs | 0.000 [0.000..0.000] range 0.000 relative 50.6% |
| 100000\|native | maxMs | 0.014 [0.008..0.015] range 0.007 relative 51.3% |
| 10000\|koi | meanMs | 0.002 [0.002..0.003] range 0.001 relative 33.7% |
| 10000\|koi | p50Ms | 0.001 [0.001..0.002] range 0.000 relative 34.4% |
| 10000\|koi | p99Ms | 0.021 [0.018..0.025] range 0.007 relative 32.1% |
| 10000\|koi | minMs | 0.001 [0.001..0.001] range 0.000 relative 38.4% |
| 10000\|koi | maxMs | 0.021 [0.018..0.025] range 0.007 relative 32.1% |
| 10000\|lokijs | meanMs | 0.012 [0.011..0.020] range 0.008 relative 66.2% |
| 10000\|lokijs | p50Ms | 0.007 [0.006..0.008] range 0.002 relative 23.0% |
| 10000\|lokijs | p99Ms | 0.088 [0.070..0.163] range 0.092 relative 104.6% |
| 10000\|lokijs | minMs | 0.006 [0.006..0.007] range 0.002 relative 25.3% |
| 10000\|lokijs | maxMs | 0.088 [0.070..0.163] range 0.092 relative 104.6% |
| 10000\|native | meanMs | 0.000 [0.000..0.000] range 0.000 relative 16.7% |
| 10000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 24.6% |
| 10000\|native | p99Ms | 0.005 [0.004..0.006] range 0.001 relative 27.6% |
| 10000\|native | minMs | 0.000 [0.000..0.000] range 0.000 relative 32.8% |
| 10000\|native | maxMs | 0.005 [0.004..0.006] range 0.001 relative 27.6% |

### Bulk load

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|koi | throughput | 1998476.162 [1778100.460..2014188.305] range 236087.845 relative 11.8% |
| 100000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|koi | p99Ms | 0.001 [0.001..0.001] range 0.000 relative 16.5% |
| 100000\|lokijs | throughput | 466478.559 [422410.124..489272.696] range 66862.572 relative 14.3% |
| 100000\|lokijs | p50Ms | 0.002 [0.002..0.002] range 0.000 relative 14.6% |
| 100000\|lokijs | p99Ms | 0.003 [0.003..0.003] range 0.001 relative 32.9% |
| 100000\|native | throughput | 28653631.748 [28015457.809..31683168.317] range 3667710.508 relative 12.8% |
| 100000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 2.4% |
| 100000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 65.6% |
| 10000\|koi | throughput | 2064392.106 [1708549.771..2253330.704] range 544780.933 relative 26.4% |
| 10000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 33.1% |
| 10000\|koi | p99Ms | 0.001 [0.001..0.001] range 0.000 relative 35.3% |
| 10000\|lokijs | throughput | 538865.688 [358908.018..566932.248] range 208024.230 relative 38.6% |
| 10000\|lokijs | p50Ms | 0.002 [0.002..0.002] range 0.001 relative 46.4% |
| 10000\|lokijs | p99Ms | 0.002 [0.002..0.006] range 0.004 relative 157.1% |
| 10000\|native | throughput | 23689665.383 [19559902.200..24607812.981] range 5047910.780 relative 21.3% |
| 10000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |

### Serial insert

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|koi | throughput | 1494084.360 [1371181.696..1599029.964] range 227848.268 relative 15.3% |
| 100000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 27.2% |
| 100000\|koi | p99Ms | 0.001 [0.001..0.001] range 0.000 relative 31.9% |
| 100000\|lokijs | throughput | 415961.482 [396355.181..427687.414] range 31332.233 relative 7.5% |
| 100000\|lokijs | p50Ms | 0.002 [0.002..0.002] range 0.000 relative 7.3% |
| 100000\|lokijs | p99Ms | 0.003 [0.003..0.003] range 0.001 relative 18.7% |
| 100000\|native | throughput | 8801364.211 [8074012.861..9277694.382] range 1203681.521 relative 13.7% |
| 100000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 25.1% |
| 10000\|koi | throughput | 2080750.385 [1273141.981..2161821.412] range 888679.431 relative 42.7% |
| 10000\|koi | p50Ms | 0.000 [0.000..0.001] range 0.000 relative 55.5% |
| 10000\|koi | p99Ms | 0.001 [0.001..0.001] range 0.001 relative 68.4% |
| 10000\|lokijs | throughput | 500189.134 [387719.001..520067.006] range 132348.006 relative 26.5% |
| 10000\|lokijs | p50Ms | 0.002 [0.002..0.002] range 0.001 relative 36.3% |
| 10000\|lokijs | p99Ms | 0.002 [0.002..0.004] range 0.002 relative 84.7% |
| 10000\|native | throughput | 32410550.931 [11237798.560..38787878.788] range 27550080.228 relative 85.0% |
| 10000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 97.6% |
| 10000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 147.6% |

### Order backfill

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|koi | elapsedMs | 317.502 [304.922..340.370] range 35.448 relative 11.2% |
| 100000\|koi | p50RoundMs | 62.107 [59.157..66.951] range 7.794 relative 12.5% |
| 100000\|koi | p99RoundMs | 66.202 [62.688..76.330] range 13.641 relative 20.6% |
| 100000\|lokijs | elapsedMs | 259.849 [259.315..266.397] range 7.082 relative 2.7% |
| 100000\|lokijs | p50RoundMs | 49.357 [49.204..49.872] range 0.667 relative 1.4% |
| 100000\|lokijs | p99RoundMs | 63.669 [62.363..65.993] range 3.630 relative 5.7% |
| 100000\|native | elapsedMs | 60.994 [59.427..69.539] range 10.112 relative 16.6% |
| 100000\|native | p50RoundMs | 12.254 [11.797..13.675] range 1.878 relative 15.3% |
| 100000\|native | p99RoundMs | 12.681 [12.029..15.243] range 3.213 relative 25.3% |
| 10000\|koi | elapsedMs | 22.057 [17.761..52.351] range 34.590 relative 156.8% |
| 10000\|koi | p50RoundMs | 4.265 [3.485..10.282] range 6.797 relative 159.4% |
| 10000\|koi | p99RoundMs | 5.390 [3.717..12.672] range 8.956 relative 166.2% |
| 10000\|lokijs | elapsedMs | 24.210 [22.726..32.457] range 9.731 relative 40.2% |
| 10000\|lokijs | p50RoundMs | 4.570 [4.118..5.872] range 1.754 relative 38.4% |
| 10000\|lokijs | p99RoundMs | 6.828 [5.459..8.390] range 2.931 relative 42.9% |
| 10000\|native | elapsedMs | 4.725 [4.526..6.206] range 1.680 relative 35.6% |
| 10000\|native | p50RoundMs | 0.932 [0.902..1.204] range 0.302 relative 32.4% |
| 10000\|native | p99RoundMs | 0.991 [0.927..1.316] range 0.389 relative 39.2% |

### Retained memory (Koi, bytes)

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 10000 | retainedBytes | 7554960.000 [7546656.000..7569320.000] range 22664.000 relative 0.3% |
| 10000 | loadedBytes | 278842208.000 [278834024.000..278875792.000] range 41768.000 relative 0.0% |
| 10000 | baselineBytes | 271295552.000 [271279064.000..271306472.000] range 27408.000 relative 0.0% |
| 100000 | retainedBytes | 74087936.000 [74086792.000..74090096.000] range 3304.000 relative 0.0% |
| 100000 | loadedBytes | 345353936.000 [345343792.000..345388992.000] range 45200.000 relative 0.0% |
| 100000 | baselineBytes | 271264792.000 [271255904.000..271298896.000] range 42992.000 relative 0.0% |


## browser (5 rounds)

browser: chrome 158.0.8127.89
core gzip: 2939 B of 10240 B (within budget)
timer-pair overhead ms: 0.000 [0.000..0.000] range 0.000 relative 0.0%
clock resolution ms: 0.1000 [0.1000..0.1000] range 0 relative 0.0%

### Point workloads (scale|workload|implementation)

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|ycsb-a\|koi | throughput | 1290322.581 [1265822.782..1345291.468] range 79468.686 relative 6.2% |
| 100000\|ycsb-a\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|koi | p99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|koi | readThroughput | 645161.290 [632911.391..672645.734] range 39734.343 relative 6.2% |
| 100000\|ycsb-a\|koi | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|koi | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|koi | updateThroughput | 645161.290 [632911.391..672645.734] range 39734.343 relative 6.2% |
| 100000\|ycsb-a\|koi | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|koi | updateP99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|lokijs | throughput | 41782.730 [40466.716..43664.944] range 3198.228 relative 7.7% |
| 100000\|ycsb-a\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|lokijs | p99Ms | 0.100 [0.100..0.200] range 0.100 relative 100.0% |
| 100000\|ycsb-a\|lokijs | readThroughput | 20891.365 [20233.358..21832.472] range 1599.114 relative 7.7% |
| 100000\|ycsb-a\|lokijs | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|lokijs | readP99Ms | 0.000 [0.000..0.100] range 0.100 relative n/a |
| 100000\|ycsb-a\|lokijs | updateThroughput | 20891.365 [20233.358..21832.472] range 1599.114 relative 7.7% |
| 100000\|ycsb-a\|lokijs | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|lokijs | updateP99Ms | 0.200 [0.200..0.200] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|native | throughput | 26086959.767 [26086954.358..28571429.869] range 2484475.511 relative 9.5% |
| 100000\|ycsb-a\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|native | readThroughput | 13043479.883 [13043477.179..14285714.934] range 1242237.755 relative 9.5% |
| 100000\|ycsb-a\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|native | updateThroughput | 13043479.883 [13043477.179..14285714.934] range 1242237.755 relative 9.5% |
| 100000\|ycsb-a\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-a\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|koi | throughput | 1652892.553 [1474201.464..1744186.042] range 269984.578 relative 16.3% |
| 100000\|ycsb-b\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|koi | readThroughput | 1574214.868 [1404029.474..1661162.786] range 257133.312 relative 16.3% |
| 100000\|ycsb-b\|koi | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|koi | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|koi | updateThroughput | 78677.686 [70171.990..83023.256] range 12851.266 relative 16.3% |
| 100000\|ycsb-b\|koi | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|koi | updateP99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|lokijs | throughput | 336700.336 [318302.387..350058.343] range 31755.956 relative 9.4% |
| 100000\|ycsb-b\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|lokijs | p99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|lokijs | readThroughput | 320673.400 [303151.194..333395.566] range 30244.372 relative 9.4% |
| 100000\|ycsb-b\|lokijs | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|lokijs | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|lokijs | updateThroughput | 16026.936 [15151.194..16662.777] range 1511.583 relative 9.4% |
| 100000\|ycsb-b\|lokijs | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|lokijs | updateP99Ms | 0.200 [0.200..0.200] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|native | throughput | 46153839.382 [40000000.000..50000007.947] range 10000007.947 relative 21.7% |
| 100000\|ycsb-b\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|native | readThroughput | 43956916.628 [38096000.000..47620007.569] range 9524007.569 relative 21.7% |
| 100000\|ycsb-b\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|native | updateThroughput | 2196922.755 [1904000.000..2380000.378] range 476000.378 relative 21.7% |
| 100000\|ycsb-b\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-b\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | throughput | 1769911.524 [1376146.792..1807228.900] range 431082.108 relative 24.4% |
| 100000\|ycsb-c\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | readThroughput | 1769911.524 [1376146.792..1807228.900] range 431082.108 relative 24.4% |
| 100000\|ycsb-c\|koi | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|koi | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | throughput | 1639344.245 [1518987.342..1801801.817] range 282814.476 relative 17.3% |
| 100000\|ycsb-c\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | readThroughput | 1639344.245 [1518987.342..1801801.817] range 282814.476 relative 17.3% |
| 100000\|ycsb-c\|lokijs | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|lokijs | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | throughput | 54545435.630 [42857139.938..60000000.000] range 17142860.062 relative 31.4% |
| 100000\|ycsb-c\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | readThroughput | 54545435.630 [42857139.938..60000000.000] range 17142860.062 relative 31.4% |
| 100000\|ycsb-c\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|ycsb-c\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|koi | throughput | 1895734.606 [1815431.168..1941747.567] range 126316.399 relative 6.7% |
| 10000\|ycsb-a\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|koi | readThroughput | 947867.303 [907715.584..970873.783] range 63158.200 relative 6.7% |
| 10000\|ycsb-a\|koi | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|koi | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|koi | updateThroughput | 947867.303 [907715.584..970873.783] range 63158.200 relative 6.7% |
| 10000\|ycsb-a\|koi | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|koi | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|lokijs | throughput | 303030.303 [293111.871..330396.476] range 37284.605 relative 12.3% |
| 10000\|ycsb-a\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|lokijs | p99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|lokijs | readThroughput | 151515.152 [146555.935..165198.238] range 18642.302 relative 12.3% |
| 10000\|ycsb-a\|lokijs | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|lokijs | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|lokijs | updateThroughput | 151515.152 [146555.935..165198.238] range 18642.302 relative 12.3% |
| 10000\|ycsb-a\|lokijs | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|lokijs | updateP99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|native | throughput | 46153847.847 [46153839.382..48000000.000] range 1846160.618 relative 4.0% |
| 10000\|ycsb-a\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|native | readThroughput | 23076923.923 [23076919.691..24000000.000] range 923080.309 relative 4.0% |
| 10000\|ycsb-a\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|native | updateThroughput | 23076923.923 [23076919.691..24000000.000] range 923080.309 relative 4.0% |
| 10000\|ycsb-a\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-a\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|koi | throughput | 2547770.706 [2453987.725..2575107.301] range 121119.576 relative 4.8% |
| 10000\|ycsb-b\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|koi | readThroughput | 2420127.393 [2331042.940..2446094.426] range 115051.485 relative 4.8% |
| 10000\|ycsb-b\|koi | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|koi | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|koi | updateThroughput | 127643.312 [122944.785..129012.876] range 6068.091 relative 4.8% |
| 10000\|ycsb-b\|koi | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|koi | updateP99Ms | 0.100 [0.000..0.100] range 0.100 relative 100.0% |
| 10000\|ycsb-b\|lokijs | throughput | 1617250.678 [1589403.974..1655172.414] range 65768.440 relative 4.1% |
| 10000\|ycsb-b\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|lokijs | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|lokijs | readThroughput | 1536226.419 [1509774.834..1572248.276] range 62473.441 relative 4.1% |
| 10000\|ycsb-b\|lokijs | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|lokijs | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|lokijs | updateThroughput | 81024.259 [79629.139..82924.138] range 3294.999 relative 4.1% |
| 10000\|ycsb-b\|lokijs | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|lokijs | updateP99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|native | throughput | 63157891.567 [60000000.000..63157907.417] range 3157907.417 relative 5.0% |
| 10000\|ycsb-b\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|native | readThroughput | 59993681.199 [56994000.000..59993696.256] range 2999696.256 relative 5.0% |
| 10000\|ycsb-b\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|native | updateThroughput | 3164210.367 [3006000.000..3164211.162] range 158211.162 relative 5.0% |
| 10000\|ycsb-b\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-b\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | throughput | 2404809.615 [2177858.443..2414486.908] range 236628.465 relative 9.8% |
| 10000\|ycsb-c\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | readThroughput | 2404809.615 [2177858.443..2414486.908] range 236628.465 relative 9.8% |
| 10000\|ycsb-c\|koi | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|koi | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | throughput | 2933985.323 [2919708.036..3022670.040] range 102962.004 relative 3.5% |
| 10000\|ycsb-c\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | readThroughput | 2933985.323 [2919708.036..3022670.040] range 102962.004 relative 3.5% |
| 10000\|ycsb-c\|lokijs | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|lokijs | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | throughput | 70588243.214 [70588223.414..75000004.470] range 4411781.056 relative 6.3% |
| 10000\|ycsb-c\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | readThroughput | 70588243.214 [70588223.414..75000004.470] range 4411781.056 relative 6.3% |
| 10000\|ycsb-c\|native | readP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | readP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | updateThroughput | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | updateP50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|ycsb-c\|native | updateP99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |

### Cold start

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|koi | meanMs | 0.000 [0.000..0.005] range 0.005 relative n/a |
| 100000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|koi | p99Ms | 0.000 [0.000..0.100] range 0.100 relative n/a |
| 100000\|koi | minMs | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|koi | maxMs | 0.000 [0.000..0.100] range 0.100 relative n/a |
| 100000\|lokijs | meanMs | 0.005 [0.000..0.005] range 0.005 relative 100.0% |
| 100000\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|lokijs | p99Ms | 0.100 [0.000..0.100] range 0.100 relative 100.0% |
| 100000\|lokijs | minMs | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|lokijs | maxMs | 0.100 [0.000..0.100] range 0.100 relative 100.0% |
| 100000\|native | meanMs | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|native | minMs | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|native | maxMs | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|koi | meanMs | 0.000 [0.000..0.005] range 0.005 relative n/a |
| 10000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|koi | p99Ms | 0.000 [0.000..0.100] range 0.100 relative n/a |
| 10000\|koi | minMs | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|koi | maxMs | 0.000 [0.000..0.100] range 0.100 relative n/a |
| 10000\|lokijs | meanMs | 0.005 [0.000..0.005] range 0.005 relative 100.0% |
| 10000\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|lokijs | p99Ms | 0.100 [0.000..0.100] range 0.100 relative 100.0% |
| 10000\|lokijs | minMs | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|lokijs | maxMs | 0.100 [0.000..0.100] range 0.100 relative 100.0% |
| 10000\|native | meanMs | 0.000 [0.000..0.005] range 0.005 relative n/a |
| 10000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|native | p99Ms | 0.000 [0.000..0.100] range 0.100 relative n/a |
| 10000\|native | minMs | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|native | maxMs | 0.000 [0.000..0.100] range 0.100 relative n/a |

### Bulk load

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|koi | throughput | 2544529.250 [2450980.409..2597402.597] range 146422.188 relative 5.8% |
| 100000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|lokijs | throughput | 609756.098 [580046.405..613873.542] range 33827.137 relative 5.5% |
| 100000\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|lokijs | p99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 100000\|native | throughput | 32258065.509 [31250001.863..38461539.872] range 7211538.010 relative 22.4% |
| 100000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|koi | throughput | 3448275.749 [3448275.749..3571428.328] range 123152.579 relative 3.6% |
| 10000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|lokijs | throughput | 684931.511 [666666.667..694444.440] range 27777.773 relative 4.1% |
| 10000\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|lokijs | p99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 10000\|native | throughput | 33333312.141 [33333312.141..33333365.123] range 52.982 relative 0.0% |
| 10000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |

### Serial insert

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|koi | throughput | 2222222.222 [2127659.661..2298850.625] range 171190.964 relative 7.7% |
| 100000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|lokijs | throughput | 557103.063 [555555.556..566572.235] range 11016.679 relative 2.0% |
| 100000\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|lokijs | p99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 100000\|native | throughput | 20000000.000 [11764707.202..24999994.040] range 13235286.837 relative 66.2% |
| 100000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 100000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|koi | throughput | 2898550.685 [2777777.851..2985074.499] range 207296.648 relative 7.2% |
| 10000\|koi | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|koi | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|lokijs | throughput | 657894.735 [638977.642..660066.013] range 21088.371 relative 3.2% |
| 10000\|lokijs | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|lokijs | p99Ms | 0.100 [0.100..0.100] range 0.000 relative 0.0% |
| 10000\|native | throughput | 40000000.000 [33333338.632..40000000.000] range 6666661.368 relative 16.7% |
| 10000\|native | p50Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |
| 10000\|native | p99Ms | 0.000 [0.000..0.000] range 0.000 relative 0.0% |

### Order backfill

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 100000\|koi | elapsedMs | 150.900 [147.200..156.500] range 9.300 relative 6.2% |
| 100000\|koi | p50RoundMs | 30.200 [29.300..31.300] range 2.000 relative 6.6% |
| 100000\|koi | p99RoundMs | 31.600 [30.500..33.500] range 3.000 relative 9.5% |
| 100000\|lokijs | elapsedMs | 224.500 [214.600..226.300] range 11.700 relative 5.2% |
| 100000\|lokijs | p50RoundMs | 42.400 [40.800..43.500] range 2.700 relative 6.4% |
| 100000\|lokijs | p99RoundMs | 53.200 [51.800..53.800] range 2.000 relative 3.8% |
| 100000\|native | elapsedMs | 60.000 [59.200..60.900] range 1.700 relative 2.8% |
| 100000\|native | p50RoundMs | 11.900 [11.800..12.200] range 0.400 relative 3.4% |
| 100000\|native | p99RoundMs | 12.300 [12.000..12.600] range 0.600 relative 4.9% |
| 10000\|koi | elapsedMs | 11.100 [10.900..12.400] range 1.500 relative 13.5% |
| 10000\|koi | p50RoundMs | 2.200 [2.100..2.500] range 0.400 relative 18.2% |
| 10000\|koi | p99RoundMs | 2.300 [2.200..2.700] range 0.500 relative 21.7% |
| 10000\|lokijs | elapsedMs | 19.100 [18.700..20.000] range 1.300 relative 6.8% |
| 10000\|lokijs | p50RoundMs | 3.700 [3.600..4.000] range 0.400 relative 10.8% |
| 10000\|lokijs | p99RoundMs | 4.400 [4.300..4.700] range 0.400 relative 9.1% |
| 10000\|native | elapsedMs | 4.600 [4.600..4.700] range 0.100 relative 2.2% |
| 10000\|native | p50RoundMs | 0.900 [0.900..1.000] range 0.100 relative 11.1% |
| 10000\|native | p99RoundMs | 1.000 [1.000..1.000] range 0.000 relative 0.0% |

### Retained memory (Koi, bytes)

| case | metric | median [min..max] range relative |
| --- | --- | --- |
| 10000 | retainedBytes | 4628076.000 [4628076.000..4628508.000] range 432.000 relative 0.0% |
| 10000 | loadedBytes | 188912936.000 [188895328.000..188920596.000] range 25268.000 relative 0.0% |
| 10000 | baselineBytes | 184284860.000 [184267228.000..184292088.000] range 24860.000 relative 0.0% |
| 100000 | retainedBytes | 45648156.000 [45647508.000..45649128.000] range 1620.000 relative 0.0% |
| 100000 | loadedBytes | 229938604.000 [229922616.000..229946912.000] range 24296.000 relative 0.0% |
| 100000 | baselineBytes | 184291096.000 [184273488.000..184298756.000] range 25268.000 relative 0.0% |

