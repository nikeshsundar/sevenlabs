// Prints the length weight of every line on stdin. See duration-estimator.h.
#include <cstdint>
#include <cmath>
#include <cstring>
#include <iostream>
#include <string>
#include "duration-estimator.h"
int main() { std::string line; (void) duration_estimate_tokens; while (std::getline(std::cin, line)) std::cout << duration_total_weight(line) << "\n"; }
